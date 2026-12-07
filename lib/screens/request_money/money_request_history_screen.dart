import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/api/dio_client.dart';
import '../../core/utils/money.dart';
import '../../widgets/common/mbongo_sub_app_bar.dart';
import '../appro/approvals_screen.dart';

final moneyRequestsProvider =
    FutureProvider.autoDispose<List<Map<String, dynamic>>>((ref) async {
  final response =
      await ref.read(dioClientProvider).get('/transactions/money-requests');
  return (response['data'] as List? ?? [])
      .map((e) => Map<String, dynamic>.from(e as Map))
      .toList();
});

class MoneyRequestHistoryScreen extends ConsumerWidget {
  const MoneyRequestHistoryScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) => Scaffold(
        appBar: MbongoSubAppBar(title: 'Mes demandes'),
        body: ref.watch(moneyRequestsProvider).when(
              loading: () => const Center(child: CircularProgressIndicator()),
              error: (error, _) => Center(
                  child: Column(mainAxisSize: MainAxisSize.min, children: [
                Text(error.toString()),
                TextButton(
                    onPressed: () => ref.invalidate(moneyRequestsProvider),
                    child: const Text('Réessayer')),
              ])),
              data: (requests) => RefreshIndicator(
                onRefresh: () async {
                  ref.invalidate(moneyRequestsProvider);
                  await ref.read(moneyRequestsProvider.future);
                },
                child: ListView(
                    padding: const EdgeInsets.all(16),
                    physics: const AlwaysScrollableScrollPhysics(),
                    children: [
                      const Text(
                          'Les 100 demandes les plus récentes. Une demande ne déplace aucun argent avant son paiement.'),
                      if (requests.isEmpty)
                        const Padding(
                            padding: EdgeInsets.all(32),
                            child: Text('Aucune demande pour le moment.')),
                      ...requests.map((item) {
                        final sent = item['direction'] == 'SENT';
                        final metadata = item['metadata'] is Map
                            ? item['metadata'] as Map
                            : {};
                        final status = item['status'];
                        final label = metadata['cancelled'] == true
                            ? 'Annulée'
                            : status == 'SUCCESS'
                                ? 'Payée'
                                : status == 'FAILED'
                                    ? 'Refusée'
                                    : 'En attente';
                        final name = sent
                            ? metadata['targetName'] ??
                                metadata['targetPhone'] ??
                                ''
                            : metadata['requesterName'] ??
                                metadata['requesterPhone'] ??
                                '';
                        return Card(
                            child: Padding(
                                padding: const EdgeInsets.all(14),
                                child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                          '${sent ? 'Envoyée à' : 'Reçue de'} $name',
                                          style: const TextStyle(
                                              fontWeight: FontWeight.bold)),
                                      Text(
                                          '${Money.format(item['amount'] as num, item['currency']?.toString() ?? 'CDF')} · $label'),
                                      if (item['fee'] is num)
                                        Text(
                                            'Frais du payeur : ${Money.format(item['fee'] as num, item['currency']?.toString() ?? 'CDF')}'),
                                      if (metadata['reason'] != null)
                                        Text(metadata['reason'].toString()),
                                      Text(
                                          'Référence : ${item['reference'] ?? ''}'),
                                      if (!sent && status == 'PENDING')
                                        TextButton(
                                            onPressed: () async {
                                              await Navigator.push(
                                                  context,
                                                  MaterialPageRoute(
                                                      builder: (_) =>
                                                          const ApprovalsScreen()));
                                              ref.invalidate(
                                                  moneyRequestsProvider);
                                            },
                                            child: const Text(
                                                'Examiner la demande')),
                                      if (sent && status == 'PENDING')
                                        _CancelRequestButton(
                                            id: item['id'].toString()),
                                    ])));
                      }),
                    ]),
              ),
            ),
      );
}

class _CancelRequestButton extends ConsumerStatefulWidget {
  final String id;
  const _CancelRequestButton({required this.id});
  @override
  ConsumerState<_CancelRequestButton> createState() =>
      _CancelRequestButtonState();
}

class _CancelRequestButtonState extends ConsumerState<_CancelRequestButton> {
  bool busy = false;
  @override
  Widget build(BuildContext context) => TextButton(
      onPressed: busy
          ? null
          : () async {
              setState(() => busy = true);
              try {
                await ref
                    .read(dioClientProvider)
                    .post('/transactions/${widget.id}/cancel-request', {});
                ref.invalidate(moneyRequestsProvider);
              } catch (error) {
                if (context.mounted) {
                  ScaffoldMessenger.of(context)
                      .showSnackBar(SnackBar(content: Text(error.toString())));
                }
              } finally {
                if (mounted) setState(() => busy = false);
              }
            },
      child: Text(busy ? 'Annulation…' : 'Annuler ma demande'));
}
