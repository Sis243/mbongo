import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:printing/printing.dart';
import '../data/toll_api.dart';

Future<void> printTollReceipt(Map<String, dynamic> receipt,
    {required double widthMm, required bool duplicate}) async {
  final doc = pw.Document();
  final currency = receipt['currency'].toString();
  doc.addPage(pw.Page(
      pageFormat: PdfPageFormat(
          widthMm * PdfPageFormat.mm, 120 * PdfPageFormat.mm,
          marginAll: 3 * PdfPageFormat.mm),
      build: (_) => pw.Column(
              crossAxisAlignment: pw.CrossAxisAlignment.stretch,
              children: [
                pw.Text('MBONGO',
                    textAlign: pw.TextAlign.center,
                    style: pw.TextStyle(
                        fontSize: 14, fontWeight: pw.FontWeight.bold)),
                pw.SizedBox(height: 4),
                pw.Text('RECU PEAGE - DEMONSTRATION',
                    textAlign: pw.TextAlign.center,
                    style: const pw.TextStyle(fontSize: 8)),
                pw.Text('AUCUN FONDS REEL',
                    textAlign: pw.TextAlign.center,
                    style: pw.TextStyle(
                        fontSize: 8, fontWeight: pw.FontWeight.bold)),
                if (duplicate)
                  pw.Text('DUPLICATA', textAlign: pw.TextAlign.center),
                pw.SizedBox(height: 6),
                pw.Text(receipt['company'].toString(),
                    textAlign: pw.TextAlign.center),
                pw.Text(receipt['site'].toString(),
                    textAlign: pw.TextAlign.center),
                pw.SizedBox(height: 6),
                pw.Text(
                    tollMoney(receipt['total'], currency).replaceAll(' ', ' '),
                    textAlign: pw.TextAlign.center,
                    style: pw.TextStyle(
                        fontSize: 14, fontWeight: pw.FontWeight.bold)),
                pw.SizedBox(height: 6),
                for (final item in [
                  ('Ticket', receipt['ticket']),
                  (
                    'Date du site',
                    receipt['dateLabel'] ?? receipt['confirmedAt']
                  ),
                  ('Fuseau du site', receipt['timezone']),
                  ('Montant', tollMoney(receipt['amount'], currency)),
                  ('Frais', tollMoney(receipt['fee'], currency)),
                  ('Moyen', receipt['method']),
                  ('Agent', receipt['agentReference']),
                  ('Paiement', receipt['paymentStatus']),
                  ('Reglement bancaire', receipt['settlementStatus']),
                  ('Passage', receipt['passageStatus'])
                ])
                  pw.Padding(
                      padding: const pw.EdgeInsets.symmetric(vertical: 1),
                      child: pw.Text(
                          '${item.$1} : ${item.$2}'.replaceAll(' ', ' '),
                          style: const pw.TextStyle(fontSize: 6))),
                pw.SizedBox(height: 6),
                pw.Center(
                    child: pw.BarcodeWidget(
                        barcode: pw.Barcode.qrCode(),
                        data: receipt['receiptUrl'].toString(),
                        width: 26 * PdfPageFormat.mm,
                        height: 26 * PdfPageFormat.mm)),
                pw.SizedBox(height: 4),
                pw.Text(receipt['receiptReference'].toString(),
                    textAlign: pw.TextAlign.center,
                    style: const pw.TextStyle(fontSize: 6)),
                pw.SizedBox(height: 6),
                pw.Text(
                    'Le paiement et le credit bancaire sont distincts. Consultez le QR pour le statut actuel. Aucune barriere physique connectee.',
                    textAlign: pw.TextAlign.center,
                    style: const pw.TextStyle(fontSize: 6)),
              ])));
  await Printing.layoutPdf(
      onLayout: (_) async => doc.save(),
      name: 'MBONGO-Peage-${receipt['receiptReference']}.pdf',
      format:
          PdfPageFormat(widthMm * PdfPageFormat.mm, 120 * PdfPageFormat.mm));
}
