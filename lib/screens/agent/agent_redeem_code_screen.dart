import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/dio_client.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/mbongo_theme.dart';
import '../../core/utils/money.dart';
import '../../widgets/common/app_scaffold.dart';
import '../../widgets/business/business_wallet_card.dart';

class AgentRedeemCodeScreen extends ConsumerStatefulWidget {
  const AgentRedeemCodeScreen({super.key});

  @override
  ConsumerState<AgentRedeemCodeScreen> createState() =>
      _AgentRedeemCodeScreenState();
}

class _AgentRedeemCodeScreenState extends ConsumerState<AgentRedeemCodeScreen> {
  final _codeCtrl = TextEditingController();
  bool _loading = false;
  bool _success = false;
  Map<String, dynamic>? _result;

  @override
  void dispose() {
    _codeCtrl.dispose();
    super.dispose();
  }

  Future<void> _redeem() async {
    if (_loading) return;
    final code = _codeCtrl.text.trim().replaceAll(' ', '');
    if (!RegExp(r'^\d{6}$').hasMatch(code)) {
      _snack('Le code doit comporter 6 chiffres.');
      return;
    }

    setState(() => _loading = true);
    try {
      final client = ref.read(dioClientProvider);
      final preview = await client
          .post('/transactions/withdrawal-code/preview', {'code': code});
      if (!mounted) return;
      if (preview['replayed'] == true) {
        setState(() {
          _success = true;
          _result = preview;
        });
        return;
      }
      final currency = preview['currency'] as String;
      String display(String field, String unit) =>
          Money.format((preview[field] as num).toDouble(), unit);
      final confirmed = await showDialog<bool>(
          context: context,
          builder: (context) => AlertDialog(
                title: const Text('Confirmer la remise des espèces'),
                content: Text(
                    'Espèces au client : ${display('amount', currency)}\nFrais client : ${display('fee', currency)}\nTotal wallet : ${display('total', currency)}\nVotre commission : ${display('agentCommission', 'CDF')}'),
                actions: [
                  TextButton(
                      onPressed: () => Navigator.pop(context, false),
                      child: const Text('Annuler')),
                  FilledButton(
                      onPressed: () => Navigator.pop(context, true),
                      child: const Text('Confirmer le retrait')),
                ],
              ));
      if (confirmed != true || !mounted) return;
      final resp = await client.post('/transactions/withdrawal-code/redeem', {
        'code': code,
        'expectedAmount': preview['amount'],
      });
      ref.invalidate(businessWalletProvider);
      if (!mounted) return;
      setState(() {
        _success = true;
        _result = Map<String, dynamic>.from(resp as Map);
      });
    } catch (e) {
      if (!mounted) return;
      _snack(e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _reset() => setState(() {
        _success = false;
        _result = null;
        _codeCtrl.clear();
      });

  void _snack(String msg) =>
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));

  @override
  Widget build(BuildContext context) {
    final palette = MbongoThemeController.current;

    return AppScaffold(
      title: 'Valider un code de retrait',
      child: _success ? _buildSuccess(palette) : _buildForm(palette),
    );
  }

  Widget _buildForm(MbongoThemePalette palette) {
    return Padding(
      padding: const EdgeInsets.all(20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: AppColors.gold.withValues(alpha: 0.1),
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: AppColors.gold.withValues(alpha: 0.3)),
            ),
            child: const Row(
              children: [
                Icon(Icons.qr_code_rounded, color: AppColors.gold),
                SizedBox(width: 10),
                Expanded(
                  child: Text(
                    'Saisissez le code à 6 chiffres fourni par le client.',
                    style: TextStyle(color: AppColors.textSoft, fontSize: 13),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 24),
          TextField(
            controller: _codeCtrl,
            keyboardType: TextInputType.number,
            maxLength: 6,
            autofocus: true,
            textAlign: TextAlign.center,
            style: const TextStyle(
              fontSize: 32,
              fontWeight: FontWeight.w900,
              letterSpacing: 12,
            ),
            decoration: const InputDecoration(
              labelText: 'Code client',
              counterText: '',
              prefixIcon: Icon(Icons.pin_rounded),
            ),
            onSubmitted: (_) => _redeem(),
          ),
          const SizedBox(height: 24),
          SizedBox(
            height: 54,
            child: ElevatedButton.icon(
              onPressed: _loading ? null : _redeem,
              icon: _loading
                  ? const SizedBox(
                      width: 18,
                      height: 18,
                      child: CircularProgressIndicator(
                          strokeWidth: 2.4, color: Colors.white))
                  : const Icon(Icons.check_circle_rounded),
              label: Text(_loading ? 'Vérification...' : 'Valider le retrait'),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildSuccess(MbongoThemePalette palette) {
    final amount = (_result?['amount'] as num?)?.toDouble() ?? 0;
    final currency = _result?['currency']?.toString() ?? 'CDF';
    final ref = _result?['reference']?.toString() ?? '';

    return Padding(
      padding: const EdgeInsets.all(20),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Container(
            width: 80,
            height: 80,
            decoration: BoxDecoration(
              color: AppColors.green.withValues(alpha: 0.15),
              borderRadius: BorderRadius.circular(24),
            ),
            child: const Icon(Icons.check_circle_rounded,
                color: AppColors.green, size: 44),
          ),
          const SizedBox(height: 20),
          const Text('Retrait validé !',
              style: TextStyle(
                color: AppColors.text,
                fontSize: 22,
                fontWeight: FontWeight.w900,
              )),
          const SizedBox(height: 8),
          Text(
            _result?['replayed'] == true
                ? 'Retrait déjà validé. Ne remettez pas les espèces une seconde fois.'
                : 'Remettez $currency ${amount.toStringAsFixed(2)} au client.',
            style: const TextStyle(color: AppColors.textSoft, fontSize: 15),
            textAlign: TextAlign.center,
          ),
          const SizedBox(height: 4),
          Text(
              'Commission : ${Money.format((_result?["agentCommission"] as num?)?.toDouble() ?? 0, "CDF")}'),
          Text('Réf : $ref',
              style: const TextStyle(color: AppColors.muted, fontSize: 12)),
          const SizedBox(height: 32),
          SizedBox(
            width: double.infinity,
            child: ElevatedButton(
              onPressed: _reset,
              child: const Text('Nouveau retrait'),
            ),
          ),
        ],
      ),
    );
  }
}
