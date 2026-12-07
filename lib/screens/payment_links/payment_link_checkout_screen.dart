import 'package:url_launcher/url_launcher.dart';
import '../../widgets/common/cadeco_brand.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/api/dio_client.dart';
import '../../core/utils/money.dart';
import '../../features/wallet/presentation/wallet_notifier.dart';
import '../../services/payment_link_session.dart';
import '../../widgets/common/app_scaffold.dart';
import '../../widgets/common/transaction_confirm_sheet.dart';

class PaymentLinkCheckoutScreen extends ConsumerStatefulWidget {
  final String linkId;
  const PaymentLinkCheckoutScreen({super.key, required this.linkId});
  @override
  ConsumerState<PaymentLinkCheckoutScreen> createState() =>
      _PaymentLinkCheckoutState();
}

class _PaymentLinkCheckoutState
    extends ConsumerState<PaymentLinkCheckoutScreen> {
  late final _session = PaymentLinkSession(widget.linkId);
  Map<String, dynamic>? _quote;
  Map<String, dynamic>? _receipt;
  String? _error;
  bool _busy = false;
  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final quote =
          await _session.prepare(ref.read(dioClientProvider), refresh: true);
      if (!mounted) return;
      setState(() {
        _quote = quote;
        if (quote['settled'] == true) {
          _receipt = Map<String, dynamic>.from(quote['receipt'] as Map);
        }
      });
    } catch (error) {
      if (mounted) setState(() => _error = error.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _pay() async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final quote = await _session.prepare(ref.read(dioClientProvider));
      if (!mounted) return;
      final currency = quote['currency'] as String;
      final accepted = await showTransactionConfirmSheet(
          context: context,
          title: 'Payer le lien depuis mon wallet',
          icon: Icons.link,
          rows: [
            ConfirmRow(
                label: 'Bénéficiaire',
                value: quote['receiverName']?.toString() ?? ''),
            ConfirmRow(
                label: 'Montant reçu',
                value: Money.format(
                    (quote['amount'] as num).toDouble(), currency)),
            ConfirmRow(
                label: 'Frais',
                value:
                    Money.format((quote['fee'] as num).toDouble(), currency)),
            ConfirmRow(
                label: 'Total débité',
                value:
                    Money.format((quote['total'] as num).toDouble(), currency),
                bold: true),
          ]);
      if (!accepted || !mounted) return;
      final result = await _session.pay(ref.read(dioClientProvider));
      if (!mounted) return;
      ref.read(walletProvider.notifier).refresh();
      setState(() => _receipt = result);
    } catch (error) {
      if (mounted) setState(() => _error = error.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final quote = _quote;
    final receipt = _receipt;
    return AppScaffold(
        title: 'Paiement du lien',
        child: ListView(padding: const EdgeInsets.all(24), children: [
          if (receipt != null) ...[
            const Icon(Icons.check_circle, size: 64, color: Colors.green),
            const Text('Paiement encaissé', textAlign: TextAlign.center),
            Text(
                Money.format((receipt['amount'] as num).toDouble(),
                    receipt['currency'] as String),
                textAlign: TextAlign.center),
            Text('Référence : ${receipt['reference']}'),
            if (receipt['replayed'] == true)
              const Text('Ce paiement était déjà validé. Aucun nouveau débit.'),
          ] else ...[
            if (quote != null) ...[
              Text(quote['title']?.toString() ?? '',
                  style: Theme.of(context).textTheme.headlineSmall),
              Text('Bénéficiaire : ${quote['receiverName']}'),
              Text(
                  'Montant reçu : ${Money.format((quote['amount'] as num).toDouble(), quote['currency'] as String)}'),
              Text(
                  'Frais : ${Money.format((quote['fee'] as num).toDouble(), quote['currency'] as String)}'),
              Text(
                  'Total débité : ${Money.format((quote['total'] as num).toDouble(), quote['currency'] as String)}'),
              const SizedBox(height: 20),
              FilledButton(
                  onPressed: _busy ? null : _pay,
                  child: const Text('Payer depuis mon wallet')),
              if (quote['externalAvailable'] == true &&
                  quote['publicUrl'] is String)
                TextButton(
                    onPressed: _busy
                        ? null
                        : () async {
                            final opened = await launchUrl(
                                Uri.parse(quote['publicUrl'] as String),
                                mode: LaunchMode.externalApplication);
                            if (!opened && mounted) {
                              setState(() => _error =
                                  'Impossible d’ouvrir la page de paiement.');
                            }
                          },
                    child: const Text('Autres moyens de paiement')),
            ],
            if (_busy) const Center(child: CircularProgressIndicator()),
            if (_error != null) ...[
              Text(_error!, style: const TextStyle(color: Colors.red)),
              TextButton(
                  onPressed: _busy ? null : _load,
                  child: const Text('Actualiser le paiement')),
            ],
          ],
          const SizedBox(height: 24),
          const Center(child: CadecoBrand(width: 148)),
        ]));
  }
}
