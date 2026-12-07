import 'dart:convert';
import 'dart:io';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/api/dio_client.dart';
import '../../widgets/common/mbongo_sub_app_bar.dart';
import '../agent/agent_shell.dart';
import '../merchant/merchant_shell.dart';
import '../../features/business/business_access_provider.dart';

final businessAccountsProvider =
    FutureProvider.autoDispose<Map<String, dynamic>>((ref) async {
  final client = ref.read(dioClientProvider);
  final results = await Future.wait([
    ref.watch(businessAccessProvider.future),
    client.get('/business-applications/policies')
  ]);
  return {...results[0], 'policies': results[1]['data'] ?? []};
});

void refreshBusinessAccounts(WidgetRef ref) {
  ref.invalidate(businessAccessProvider);
  ref.invalidate(businessAccountsProvider);
}

class BusinessAccountScreen extends ConsumerWidget {
  const BusinessAccountScreen({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) => Scaffold(
        appBar: MbongoSubAppBar(title: 'Mon statut et mon activité'),
        body: ref.watch(businessAccountsProvider).when(
              loading: () => const Center(child: CircularProgressIndicator()),
              error: (error, _) => Center(
                  child: Column(mainAxisSize: MainAxisSize.min, children: [
                Text(error.toString()),
                TextButton(
                    onPressed: () => refreshBusinessAccounts(ref),
                    child: const Text('Réessayer'))
              ])),
              data: (data) {
                final roles = data['roles'] as List? ?? ['CLIENT'];
                final applications = (data['applications'] as List? ?? [])
                    .cast<Map<String, dynamic>>();
                final policies = (data['policies'] as List? ?? [])
                    .cast<Map<String, dynamic>>();
                return RefreshIndicator(
                  onRefresh: () async {
                    refreshBusinessAccounts(ref);
                    await ref.read(businessAccountsProvider.future);
                  },
                  child: ListView(
                      physics: const AlwaysScrollableScrollPhysics(),
                      padding: const EdgeInsets.all(16),
                      children: [
                        ListTile(
                            leading: Icon(roles.contains('AGENT')
                                ? Icons.support_agent_rounded
                                : roles.contains('MERCHANT')
                                    ? Icons.store_rounded
                                    : Icons.person),
                            title: Text(roles.contains('AGENT')
                                ? 'Agent : votre activité est validée'
                                : roles.contains('MERCHANT')
                                    ? 'Marchand : votre activité est validée'
                                    : 'Client : votre compte principal'),
                            subtitle: Text(roles.contains('AGENT') ||
                                    roles.contains('MERCHANT')
                                ? 'Votre espace professionnel est accessible. Vos services clients restent disponibles.'
                                : 'Les fonctions agent et marchand nécessitent un dossier et l’accord de la direction.')),
                        for (final role in ['AGENT', 'MERCHANT'])
                          Card(
                              child: Padding(
                                  padding: const EdgeInsets.all(16),
                                  child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                            roles.contains(role)
                                                ? role == 'AGENT'
                                                    ? 'Mon espace agent'
                                                    : 'Mon espace marchand'
                                                : role == 'AGENT'
                                                    ? 'Devenir agent'
                                                    : 'Devenir marchand',
                                            style: Theme.of(context)
                                                .textTheme
                                                .titleLarge),
                                        if (roles.contains(role))
                                          FilledButton.icon(
                                              onPressed: () => Navigator.push(
                                                  context,
                                                  MaterialPageRoute(
                                                      builder: (_) => role ==
                                                              'AGENT'
                                                          ? const AgentShell()
                                                          : const MerchantShell())),
                                              icon: const Icon(Icons.verified),
                                              label: const Text(
                                                  'Accéder à mon espace validé'))
                                        else ...[
                                          const ListTile(
                                              contentPadding: EdgeInsets.zero,
                                              leading: Icon(Icons.lock_outline),
                                              title: Text(
                                                  'Accès professionnel non activé')),
                                          if (applications.any((a) =>
                                              a['role'] == role &&
                                              a['status'] == 'APPROVED'))
                                            const Text(
                                                'Dossier validé. Si l’espace est suspendu ou indisponible, contactez la direction.'),
                                          ...applications
                                              .where((a) =>
                                                  a['role'] == role &&
                                                  [
                                                    'DRAFT',
                                                    'SUBMITTED',
                                                    'REJECTED'
                                                  ].contains(a['status']))
                                              .take(3)
                                              .map((app) => _ApplicationCard(
                                                  application: app)),
                                          if (!applications.any((a) =>
                                              a['role'] == role &&
                                              ['DRAFT', 'SUBMITTED', 'APPROVED']
                                                  .contains(a['status'])))
                                            _NewApplication(
                                                role: role,
                                                policy: policies
                                                    .where((p) =>
                                                        p['role'] == role)
                                                    .firstOrNull),
                                        ],
                                      ]))),
                      ]),
                );
              },
            ),
      );
}

class _NewApplication extends ConsumerStatefulWidget {
  final String role;
  final Map<String, dynamic>? policy;
  const _NewApplication({required this.role, this.policy});
  @override
  ConsumerState<_NewApplication> createState() => _NewApplicationState();
}

class _NewApplicationState extends ConsumerState<_NewApplication> {
  bool busy = false;
  @override
  Widget build(BuildContext context) {
    final policy = widget.policy;
    if (policy == null ||
        policy['configured'] != true ||
        policy['enabled'] != true) {
      return const Text(
          'La direction doit publier les conditions et les pièces exigées avant l’ouverture des demandes.');
    }
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(policy['conditions'].toString()),
      const SizedBox(height: 8),
      ...((policy['documents'] as List?) ?? [])
          .map((doc) => Text('• ${doc['label']}')),
      const SizedBox(height: 10),
      FilledButton(
          onPressed: busy
              ? null
              : () async {
                  final result = await showDialog<Map<String, String>>(
                    context: context,
                    builder: (_) => const _BusinessIdentityDialog(),
                  );
                  if (result == null || !mounted) return;
                  setState(() => busy = true);
                  try {
                    await ref.read(dioClientProvider).post(
                        '/business-applications',
                        {'role': widget.role, ...result});
                    refreshBusinessAccounts(ref);
                  } catch (error) {
                    if (context.mounted) {
                      ScaffoldMessenger.of(context).showSnackBar(
                          SnackBar(content: Text(error.toString())));
                    }
                  } finally {
                    if (mounted) setState(() => busy = false);
                  }
                },
          child: Text(busy ? 'Ouverture…' : 'Préparer mon dossier')),
    ]);
  }
}

class _ApplicationCard extends ConsumerStatefulWidget {
  final Map<String, dynamic> application;
  const _ApplicationCard({required this.application});
  @override
  ConsumerState<_ApplicationCard> createState() => _ApplicationCardState();
}

class _ApplicationCardState extends ConsumerState<_ApplicationCard> {
  bool busy = false;
  bool accepted = false;
  Future<void> action(Future<void> Function() work) async {
    if (busy) return;
    setState(() => busy = true);
    try {
      await work();
      refreshBusinessAccounts(ref);
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(error.toString())));
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final app = widget.application;
    final status = app['status'];
    if (status == 'SUBMITTED') {
      return const ListTile(
          leading: Icon(Icons.hourglass_empty),
          title: Text('Dossier en attente de la direction'),
          subtitle: Text(
              'Les opérations professionnelles restent bloquées jusqu’à la validation.'));
    }
    if (status == 'REJECTED') {
      return ListTile(
          leading: const Icon(Icons.info_outline),
          title: const Text('Dossier refusé'),
          subtitle: Text(
              app['reviewReason']?.toString() ?? 'Contactez la direction.'));
    }
    final policy =
        jsonDecode(app['policySnapshot'] as String) as Map<String, dynamic>;
    final documents = (app['documents'] as List? ?? []).cast<Map>();
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text('Brouillon : ${app['businessName']}'),
      Text(policy['conditions'].toString()),
      ...((policy['documents'] as List?) ?? []).map((requirement) {
        final saved = documents
            .where((doc) => doc['requirementId'] == requirement['id'])
            .firstOrNull;
        return ListTile(
            contentPadding: EdgeInsets.zero,
            title: Text(requirement['label'].toString()),
            subtitle: Text(saved?['fileName']?.toString() ??
                'Pièce obligatoire · PDF, JPG, PNG ou WEBP · 2 Mo maximum'),
            trailing: IconButton(
                tooltip:
                    saved == null ? 'Joindre la pièce' : 'Remplacer la pièce',
                icon: Icon(saved == null
                    ? Icons.attach_file
                    : Icons.check_circle_outline),
                onPressed: busy
                    ? null
                    : () => action(() async {
                          final result = await FilePicker.platform.pickFiles(
                              type: FileType.custom,
                              allowedExtensions: [
                                'pdf',
                                'jpg',
                                'jpeg',
                                'png',
                                'webp'
                              ]);
                          if (result == null) return;
                          final file = result.files.single;
                          if (file.path == null ||
                              file.size > 2 * 1024 * 1024) {
                            throw const ApiException(
                                'La pièce doit être accessible et ne pas dépasser 2 Mo.');
                          }
                          await ref.read(dioClientProvider).postMultipart(
                              '/business-applications/${app['id']}/documents/${requirement['id']}',
                              fields: {},
                              files: {'file': File(file.path!)});
                        })));
      }),
      CheckboxListTile(
          contentPadding: EdgeInsets.zero,
          title: const Text(
              'J’accepte les conditions de la direction et confirme l’exactitude des pièces.'),
          value: accepted,
          onChanged: busy ? null : (v) => setState(() => accepted = v == true)),
      FilledButton(
          onPressed: busy || !accepted
              ? null
              : () => action(() async {
                    await ref.read(dioClientProvider).post(
                        '/business-applications/${app['id']}/submit',
                        {'accepted': true});
                  }),
          child: Text(busy ? 'En cours…' : 'Soumettre à la direction')),
      TextButton(
          onPressed: busy
              ? null
              : () => action(() async {
                    await ref
                        .read(dioClientProvider)
                        .delete('/business-applications/${app['id']}');
                  }),
          child: const Text('Annuler ce brouillon')),
    ]);
  }
}

class _BusinessIdentityDialog extends StatefulWidget {
  const _BusinessIdentityDialog();
  @override
  State<_BusinessIdentityDialog> createState() =>
      _BusinessIdentityDialogState();
}

class _BusinessIdentityDialogState extends State<_BusinessIdentityDialog> {
  final name = TextEditingController();
  final location = TextEditingController();
  final form = GlobalKey<FormState>();
  @override
  void dispose() {
    name.dispose();
    location.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
        title: const Text('Ouvrir un dossier'),
        content: SingleChildScrollView(
            child: Form(
                key: form,
                child: Column(mainAxisSize: MainAxisSize.min, children: [
                  TextFormField(
                      controller: name,
                      maxLength: 120,
                      decoration:
                          const InputDecoration(labelText: 'Nom de l’activité'),
                      validator: (v) =>
                          v?.trim().isNotEmpty == true ? null : 'Requis'),
                  TextFormField(
                      controller: location,
                      maxLength: 200,
                      decoration: const InputDecoration(
                          labelText: 'Adresse de l’activité'),
                      validator: (v) =>
                          v?.trim().isNotEmpty == true ? null : 'Requis'),
                ]))),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('Annuler')),
          FilledButton(
              onPressed: () {
                if (form.currentState!.validate()) {
                  Navigator.pop(context, {
                    'businessName': name.text.trim(),
                    'location': location.text.trim()
                  });
                }
              },
              child: const Text('Continuer'))
        ],
      );
}
