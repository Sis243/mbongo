import { BadRequestException, Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { KycDocumentSide } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { FcmService } from '../notifications/fcm.service';
import { InboxService } from '../inbox/inbox.service';
import { BrevoEmailService } from '../common/brevo-email.service';
import { SubmitKycDto } from './dto/submit-kyc.dto';
import type { KycUploadedFile } from './kyc-file.types';
import { validateKycFile } from './validate-file';
import type { SmsAdapter } from '../sms/sms-adapter.interface';

@Injectable()
export class KycService {
  private readonly logger = new Logger(KycService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly fcm: FcmService,
    private readonly inbox: InboxService,
    @Optional() private readonly brevoEmail: BrevoEmailService,
    @Optional() @Inject('SMS_ADAPTER') private readonly sms: SmsAdapter,
  ) {}

  private readonly maxFileSize = 2 * 1024 * 1024;
  private readonly allowedMimeTypes = new Set([
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/pdf',
  ]);

  async getLatestForUser(userId: string) {
    const submission = await this.prisma.kycSubmission.findFirst({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      include: { documents: { select: { id: true, side: true, fileMimeType: true, reviewStatus: true, reviewReason: true, reviewedAt: true } } },
    });
    if (!submission) return null;
    if (submission.status === 'APPROVED' || submission.status === 'REJECTED') {
      return { id: submission.id, status: submission.status,
        rejectionReason: submission.rejectionReason,
        submittedAt: submission.submittedAt, reviewedAt: submission.reviewedAt };
    }
    return submission;
  }

  async submit(_userId: string, _body: SubmitKycDto) {
    throw new BadRequestException('Téléversez les fichiers KYC : les simples liens de documents ne sont plus acceptés.');
  }

  async submitUpload(
    userId: string,
    documentType: string,
    files: {
      front?: KycUploadedFile;
      back?: KycUploadedFile;
      selfie?: KycUploadedFile;
    },
  ) {
    await this.assertCanSubmit(userId);

    const cleanDocumentType = documentType?.trim();

    if (!cleanDocumentType) {
      throw new BadRequestException('Type de document obligatoire');
    }

    const uploads = Object.values(files).filter((file): file is KycUploadedFile => Boolean(file));
    if (uploads.reduce((sum, file) => sum + file.size, 0) > 4 * 1024 * 1024) throw new BadRequestException('Dossier trop volumineux : maximum 4 Mo au total');
    for (const file of uploads) {
      if (file.size > this.maxFileSize) throw new BadRequestException('Chaque pièce doit faire au maximum 2 Mo');
      file.mimetype = validateKycFile(file);
      if (!this.allowedMimeTypes.has(file.mimetype)) throw new BadRequestException('Type de fichier non autorisé');
    }
    const documents = await Promise.all([
      this.persistUploadedDocument(userId, KycDocumentSide.FRONT, files.front),
      this.persistUploadedDocument(userId, KycDocumentSide.BACK, files.back),
      this.persistUploadedDocument(userId, KycDocumentSide.SELFIE, files.selfie),
    ]);

    const validDocuments = documents.filter(
      (item): item is { side: KycDocumentSide; fileUrl: string; fileMimeType: string } =>
        item !== null,
    );

    if (validDocuments.length === 0) {
      throw new BadRequestException('Au moins un fichier KYC est obligatoire');
    }

    const storageBackend = process.env.FIREBASE_SERVICE_ACCOUNT ? 'firebase' : 'base64';

    const uploadResult = await this.prisma.$transaction(async (tx) => {
      const submission = await tx.kycSubmission.create({
        data: {
          userId,
          status: 'SUBMITTED',
          documentType: cleanDocumentType,
          submittedAt: new Date(),
          documents: {
            create: validDocuments,
          },
        },
        include: {
          documents: true,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: userId,
          action: 'KYC_SUBMITTED_UPLOAD',
          entityType: 'KycSubmission',
          entityId: submission.id,
          metadata: JSON.stringify({
            documentType: submission.documentType,
            documentCount: submission.documents.length,
            storage: storageBackend,
          }),
        },
      });

      return submission;
    });

    // Notifs + auto-approve en non-bloquant
    this._postSubmit(userId, uploadResult.id).catch((e) =>
      this.logger.error('KYC post-submit error', e),
    );

    return { ...uploadResult, documents: uploadResult.documents.map(({ fileUrl: _fileUrl, ...document }) => document) };
  }

  private async assertCanSubmit(userId: string) {
    const latestSubmission = await this.prisma.kycSubmission.findFirst({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      select: {
        status: true,
      },
    });

    if (latestSubmission?.status === 'SUBMITTED') {
      throw new BadRequestException('Un dossier KYC est deja en attente de revue');
    }

    if (latestSubmission?.status === 'APPROVED') {
      throw new BadRequestException('Votre verification KYC est deja validee');
    }
  }

  private async persistUploadedDocument(
    _userId: string,
    side: KycDocumentSide,
    file?: KycUploadedFile,
  ) {
    if (!file) {
      return null;
    }

    if (file.size > this.maxFileSize) {
      throw new BadRequestException('Fichier KYC trop volumineux');
    }

    if (!this.allowedMimeTypes.has(file.mimetype)) {
      throw new BadRequestException('Type de fichier KYC non autorise');
    }
    validateKycFile(file);

    const storageUrl = await this.tryUploadToFirebaseStorage(file, side);
    if (storageUrl) {
      return { side, fileUrl: storageUrl, fileMimeType: file.mimetype };
    }

    // Fallback: base64 en DB (dev sans Firebase configuré)
    const base64 = file.buffer.toString('base64');
    const dataUrl = `data:${file.mimetype};base64,${base64}`;
    return { side, fileUrl: dataUrl, fileMimeType: file.mimetype };
  }

  private async tryUploadToFirebaseStorage(
    file: KycUploadedFile,
    side: string,
  ): Promise<string | null> {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
    if (!raw) return null;

    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const admin = require('firebase-admin');
      const cleaned = raw.replace(/^﻿/, '').trim();
      if (!admin.apps.length) {
        const serviceAccount = JSON.parse(cleaned) as { project_id: string };
        admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
      }

      const serviceAccount = JSON.parse(cleaned) as { project_id: string };
      const projectId = serviceAccount.project_id;
      const bucketName =
        process.env.FIREBASE_STORAGE_BUCKET ?? `${projectId}.appspot.com`;

      const bucket = admin.storage().bucket(bucketName);
      const filePath = `kyc/${Date.now()}-${side}`;
      const fileRef = bucket.file(filePath);

      await fileRef.save(file.buffer, {
        metadata: { contentType: file.mimetype },
      });

      const [signedUrl] = await fileRef.getSignedUrl({
        action: 'read',
        expires: Date.now() + 10 * 365 * 24 * 60 * 60 * 1000,
      });

      return signedUrl as string;
    } catch (e) {
      this.logger.error('Firebase Storage upload KYC echoue, fallback base64', e);
      return null;
    }
  }

  // ── Post-soumission : accusé de réception et notification direction ────────────────────────────

  private async _postSubmit(userId: string, submissionId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { name: true, phone: true, email: true, fcmToken: true },
    });
    if (!user) return;

    // Notif FCM à l'utilisateur : dossier reçu
    if (user.fcmToken) {
      await this.fcm.send({
        token: user.fcmToken,
        title: 'Dossier KYC reçu',
        body: 'Votre dossier est en cours de vérification. Résultat sous 24h.',
        data: { type: 'KYC_SUBMITTED', submissionId },
      }).catch(() => {});
    }
    await this.inbox.push(userId, 'SYSTEM', 'KYC soumis', 'Votre dossier est en cours de vérification.', { submissionId }).catch(() => {});

    // Notification de la direction pour une revue manuelle
    if (this.brevoEmail) {
      const adminEmail = process.env.ADMIN_REVIEW_EMAIL;
      if (adminEmail) {
        this.brevoEmail.send({
          to: { email: adminEmail, name: 'Admin Mbongo' },
          subject: `[MBONGO] KYC à réviser — ${user.name} (${user.phone})`,
          htmlContent: `<p>Un nouveau dossier KYC a été soumis.</p><ul><li>Nom : ${user.name}</li><li>Téléphone : ${user.phone}</li><li>ID soumission : ${submissionId}</li></ul><p><a href="https://mbongo-admin.vercel.app/kyc">Réviser dans le backoffice</a></p>`,
        }).catch(() => {});
      }
    }

    // Identity verification always requires a manual reviewer decision.
  }
}
