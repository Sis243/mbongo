import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/dio_client.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/mbongo_theme.dart';
import '../../widgets/common/app_scaffold.dart';

class WithdrawalCodeScreen extends ConsumerStatefulWidget {
  final double? initialAmount;
  const WithdrawalCodeScreen({super.key, this.initialAmount});

  @override
  ConsumerState<WithdrawalCodeScreen> createState() => _WithdrawalCodeScreenState();
}

class _WithdrawalCodeScreenState extends ConsumerState<WithdrawalCodeScreen> {
  final _amountCtrl = TextEditingController();
  final _phoneCtrl = TextEditingController();
  bool _loading = false;
  Map<String, dynamic>? _generatedCode;
  Timer? _countdownTimer;
  Duration _remaining = Duration.zero;

  @override
  void initState() {
    super.initState();
    if (widget.initialAmount != null && widget.initialAmount! > 0) {
      _amountCtrl.text = widget.initialAmount!.toStringAsFixed(0);
    }
  }

  @override
  void dispose() {
    _amountCtrl.dispose();
    _phoneCtrl.dispose();
    _countdownTimer?.cancel();
    super.dispose();
  }

  Future<void> _generate() async {
    final amountText = _amountCtrl.text.trim().replaceAll(' ', '').replaceAll(',', '');
    final amount = double.tryParse(amountText);
    if (amount == null || amount < 500) {
      _snack('Montant minimum : 500 CDF');
      return;
    }
    final recipientPhone = _phoneCtrl.text.trim();
    setState(() => _loading = true);
    try {
      final client = ref.read(dioClientProvider);
      final body = <String, dynamic>{'amount': amount, 'currency': 'CDF'};
      if (recipientPhone.isNotEmpty) body['recipientPhone'] = recipientPhone;
      final resp = await client.post('/transactions/withdrawal-code/generate', body);
      final expiresAt = DateTime.parse(resp['expiresAt'] as String);
      setState(() {
        _generatedCode = Map<String, dynamic>.from(resp as Map);
        _remaining = expiresAt.difference(DateTime.now());
      });
      _startCountdown(expiresAt);
    } catch (e) {
      _snack(e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _startCountdown(DateTime expiresAt) {
    _countdownTimer?.cancel();
    _countdownTimer = Timer.periodic(const Duration(seconds: 1), (_) {
      final r = expiresAt.difference(DateTime.now());
      if (!mounted) return;
      setState(() => _remaining = r.isNegative ? Duration.zero : r);
      if (r.isNegative) _countdownTimer?.cancel();
    });
  }

  void _copyCode() {
    final code = _generatedCode?['code']?.toString() ?? '';
    Clipboard.setData(ClipboardData(text: code));
    _snack('Code copié dans le presse-papier');
  }

  void _reset() {
    _countdownTimer?.cancel();
    setState(() { _generatedCode = null; _amountCtrl.clear(); _remaining = Duration.zero; });
  }

  void _snack(String msg) =>
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));

  String _formatDuration(Duration d) {
    final h = d.inHours;
    final m = d.inMinutes.remainder(60).toString().padLeft(2, '0');
    final s = d.inSeconds.remainder(60).toString().padLeft(2, '0');
    return h > 0 ? '$h:$m:$s' : '$m:$s';
  }

  @override
  Widget build(BuildContext context) {
    final palette = MbongoThemeController.current;

    return AppScaffold(
      title: 'Code de retrait',
      child: _generatedCode != null ? _buildCodeView(palette) : _buildForm(palette),
    );
  }

  Widget _buildForm(MbongoThemePalette palette) {
    return Padding(
      padding: const EdgeInsets.all(20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Container(
            padding: const EdgeInsets.all(20),
            decoration: BoxDecoration(
              color: palette.accent.withValues(alpha: 0.08),
              borderRadius: BorderRadius.circular(18),
              border: Border.all(color: palette.accent.withValues(alpha: 0.2)),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(children: [
                  Icon(Icons.qr_code_rounded, color: palette.accent),
                  const SizedBox(width: 10),
                  Text('Retrait sans carte', style: TextStyle(
                    color: palette.accent,
                    fontWeight: FontWeight.w900,
                    fontSize: 16,
                  )),
                ]),
                const SizedBox(height: 8),
                const Text(
                  'Générez un code à 6 chiffres valable 2 heures. Donnez-le à un agent MBONGO ou tapez-le au DAB pour retirer du cash.',
                  style: TextStyle(color: AppColors.textSoft, fontSize: 13, height: 1.5),
                ),
              ],
            ),
          ),
          const SizedBox(height: 24),
          TextField(
            controller: _amountCtrl,
            keyboardType: TextInputType.number,
            autofocus: true,
            decoration: const InputDecoration(
              labelText: 'Montant à retirer (CDF)',
              prefixIcon: Icon(Icons.payments_rounded),
              hintText: 'ex. 50000',
            ),
          ),
          const SizedBox(height: 14),
          TextField(
            controller: _phoneCtrl,
            keyboardType: TextInputType.phone,
            decoration: const InputDecoration(
              labelText: 'Envoyer à (optionnel)',
              prefixIcon: Icon(Icons.person_pin_rounded),
              hintText: '0970000099 — le code lui sera envoyé par SMS',
              helperText: 'Laissez vide pour recevoir le code sur votre propre numéro',
            ),
          ),
          const SizedBox(height: 24),
          SizedBox(
            height: 54,
            child: ElevatedButton.icon(
              onPressed: _loading ? null : _generate,
              icon: _loading
                  ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2.4, color: Colors.white))
                  : const Icon(Icons.generating_tokens_rounded),
              label: Text(_loading ? 'Génération...' : 'Générer le code'),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildCodeView(MbongoThemePalette palette) {
    final code = _generatedCode!['code']?.toString() ?? '';
    final amount = (_generatedCode!['amount'] as num).toDouble();
    final expired = _remaining == Duration.zero;

    return Padding(
      padding: const EdgeInsets.all(20),
      child: Column(
        children: [
          const SizedBox(height: 12),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(28),
            decoration: BoxDecoration(
              gradient: LinearGradient(
                colors: expired
                    ? [AppColors.muted.withValues(alpha: 0.3), AppColors.muted.withValues(alpha: 0.1)]
                    : [palette.accent.withValues(alpha: 0.15), palette.accent.withValues(alpha: 0.04)],
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
              ),
              borderRadius: BorderRadius.circular(24),
              border: Border.all(color: expired ? AppColors.muted.withValues(alpha: 0.3) : palette.accent.withValues(alpha: 0.3)),
            ),
            child: Column(
              children: [
                Text(
                  expired ? 'CODE EXPIRÉ' : (_phoneCtrl.text.trim().isNotEmpty ? 'CODE ENVOYÉ À ${_phoneCtrl.text.trim()}' : 'VOTRE CODE'),
                  style: TextStyle(
                    color: expired ? AppColors.muted : palette.accent,
                    fontSize: 11,
                    fontWeight: FontWeight.w900,
                    letterSpacing: 1.5,
                  ),
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 16),
                // Code displayed with spacing
                Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: code.split('').asMap().entries.map((e) {
                    return Container(
                      margin: EdgeInsets.only(left: e.key == 3 ? 12 : 4, right: 4),
                      width: 42,
                      height: 54,
                      decoration: BoxDecoration(
                        color: expired ? AppColors.muted.withValues(alpha: 0.1) : palette.panel,
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: expired ? AppColors.muted.withValues(alpha: 0.3) : palette.accent.withValues(alpha: 0.4)),
                      ),
                      alignment: Alignment.center,
                      child: Text(
                        e.value,
                        style: TextStyle(
                          fontSize: 26,
                          fontWeight: FontWeight.w900,
                          color: expired ? AppColors.muted : AppColors.text,
                          fontFeatures: const [FontFeature.tabularFigures()],
                        ),
                      ),
                    );
                  }).toList(),
                ),
                const SizedBox(height: 20),
                Text(
                  'CDF ${amount.toStringAsFixed(0).replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (_) => ' ')}',
                  style: const TextStyle(
                    color: AppColors.text,
                    fontSize: 22,
                    fontWeight: FontWeight.w900,
                  ),
                ),
                const SizedBox(height: 12),
                if (!expired)
                  Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Icon(Icons.timer_rounded, size: 16, color: _remaining.inMinutes < 10 ? AppColors.orange : AppColors.textSoft),
                      const SizedBox(width: 6),
                      Text(
                        'Expire dans ${_formatDuration(_remaining)}',
                        style: TextStyle(
                          color: _remaining.inMinutes < 10 ? AppColors.orange : AppColors.textSoft,
                          fontWeight: FontWeight.w700,
                          fontSize: 13,
                        ),
                      ),
                    ],
                  )
                else
                  const Text('Ce code n\'est plus valide.', style: TextStyle(color: AppColors.muted, fontSize: 13)),
              ],
            ),
          ),
          const SizedBox(height: 16),
          if (!expired) ...[
            SizedBox(
              width: double.infinity,
              child: OutlinedButton.icon(
                onPressed: _copyCode,
                icon: const Icon(Icons.copy_rounded, size: 18),
                label: const Text('Copier le code'),
              ),
            ),
            const SizedBox(height: 10),
          ],
          SizedBox(
            width: double.infinity,
            child: TextButton.icon(
              onPressed: _reset,
              icon: const Icon(Icons.refresh_rounded, size: 18),
              label: Text(expired ? 'Générer un nouveau code' : 'Annuler et retour'),
              style: TextButton.styleFrom(foregroundColor: expired ? palette.accent : AppColors.muted),
            ),
          ),
        ],
      ),
    );
  }
}
