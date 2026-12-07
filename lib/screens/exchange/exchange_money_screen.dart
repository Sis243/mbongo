import 'dart:math';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/dio_client.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/mbongo_theme.dart';
import '../../core/utils/money.dart';
import '../../features/wallet/presentation/wallet_notifier.dart';
import '../../models/account_model.dart';
import '../../widgets/cards/wallet_card.dart';
import '../../widgets/common/mbongo_money_particles.dart';
import '../../widgets/common/mbongo_sub_app_bar.dart';
import '../../widgets/common/transaction_confirm_sheet.dart';

class ExchangeMoneyScreen extends ConsumerStatefulWidget {
  const ExchangeMoneyScreen({super.key});

  @override
  ConsumerState<ExchangeMoneyScreen> createState() =>
      _ExchangeMoneyScreenState();
}

class _ExchangeMoneyScreenState extends ConsumerState<ExchangeMoneyScreen> {
  String fromCurrency = 'CDF';
  String toCurrency = 'USD';

  final amountController = TextEditingController();
  bool isLoading = false;
  double _buyRate = 0;
  double _sellRate = 0;
  double? _referenceRate;
  bool _ratesReady = false;
  String? _requestFingerprint;
  String? _idempotencyKey;

  @override
  void initState() {
    super.initState();
    _loadRates();
  }

  Future<void> _loadRates() async {
    try {
      final client = ref.read(dioClientProvider);
      final data = await client.get('/exchange/rates');
      if (mounted) {
        setState(() {
          _buyRate = ((data['buyRate'] as num?) ?? 0).toDouble();
          _sellRate = ((data['sellRate'] as num?) ?? 0).toDouble();
          _referenceRate = (data['referenceRate'] as num?)?.toDouble();
          _ratesReady = _buyRate > 0 &&
              _sellRate > 0 &&
              _buyRate.isFinite &&
              _sellRate.isFinite;
        });
      }
    } catch (_) {}
  }

  @override
  void dispose() {
    amountController.dispose();
    super.dispose();
  }

  double _parseAmount(String value) {
    return Money.parse(value) ?? 0;
  }

  double _convertedAmount(double amount) {
    if (!_ratesReady) return 0;
    if (fromCurrency == 'CDF') {
      return (amount / _buyRate * 100).floorToDouble() / 100;
    } else {
      return (amount * _sellRate * 100).floorToDouble() / 100;
    }
  }

  String _rateText() {
    if (!_ratesReady) {
      return 'Devis actualisé à la confirmation';
    }
    if (fromCurrency == 'CDF') {
      return '1 USD = ${_buyRate.toStringAsFixed(2)} FC · Vous achetez des dollars';
    } else {
      return '1 USD = ${_sellRate.toStringAsFixed(2)} FC · Vous vendez des dollars';
    }
  }

  void _switchCurrencies() {
    if (isLoading) return;
    setState(() {
      final temp = fromCurrency;
      fromCurrency = toCurrency;
      toCurrency = temp;
    });
  }

  Future<void> _submit() async {
    if (isLoading) return;
    final amount = _parseAmount(amountController.text);
    if (!amount.isFinite || amount <= 0) {
      _toast('Veuillez saisir un montant valide.');
      return;
    }
    final from = fromCurrency;
    final to = toCurrency;
    final direction = from == 'CDF' ? 'CDF_TO_USD' : 'USD_TO_CDF';
    final fingerprint = '$from:$to:$amount';
    if (_requestFingerprint != fingerprint) {
      _requestFingerprint = fingerprint;
      _idempotencyKey =
          '${DateTime.now().microsecondsSinceEpoch}-${Random.secure().nextInt(1 << 32)}';
    }
    setState(() => isLoading = true);
    try {
      final client = ref.read(dioClientProvider);
      final quote = await client
          .post('/exchange/quote', {'amount': amount, 'direction': direction});
      final rate = (quote['rate'] as num).toDouble();
      final converted =
          (quote[from == 'CDF' ? 'usdAmount' : 'cdfAmount'] as num).toDouble();
      if (!mounted) return;
      final confirmed = await showTransactionConfirmSheet(
        context: context,
        title: from == 'CDF' ? 'Acheter des dollars' : 'Vendre des dollars',
        icon: Icons.currency_exchange_rounded,
        rows: [
          ConfirmRow(
              label: 'Vous envoyez',
              value: Money.format(amount, from),
              bold: true),
          ConfirmRow(
              label: 'Vous recevez',
              value: Money.format(converted, to),
              bold: true),
          ConfirmRow(label: 'Taux appliqué', value: '1 USD = $rate CDF'),
        ],
      );
      if (!confirmed || !mounted) return;
      final result = await client.post('/exchange/execute', {
        'amount': amount,
        'direction': direction,
        'idempotencyKey': _idempotencyKey,
        'expectedRate': rate
      });
      final settled = (result['convertedAmount'] as num).toDouble();
      await ref.read(walletProvider.notifier).refresh();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
          content: Text(
              'Échange effectué : ${Money.format(amount, from)} $from → ${Money.format(settled, to)} $to')));
      Navigator.pop(context);
    } on ApiException catch (error) {
      if (mounted) _toast(error.message);
    } catch (_) {
      if (mounted) {
        _toast(
            'Échange impossible pour le moment. Vérifiez votre historique avant de réessayer.');
      }
    } finally {
      if (mounted) setState(() => isLoading = false);
    }
  }

  void _toast(String message) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(message)),
    );
  }

  @override
  Widget build(BuildContext context) {
    final palette = MbongoThemeController.current;
    final walletData = ref.watch(walletProvider).valueOrNull;
    final sourceBalance = walletData?.balanceFor(fromCurrency);
    final selectedWallet = walletData != null && sourceBalance != null
        ? AccountModel(
            id: walletData.id,
            type: 'Portefeuille $fromCurrency',
            currency: fromCurrency,
            number: 'MBONGO-$fromCurrency',
            balance: sourceBalance,
            selected: true,
          )
        : null;
    final amount = _parseAmount(amountController.text);
    final converted = _convertedAmount(amount);

    return Scaffold(
      backgroundColor: palette.shellBottom,
      appBar: MbongoSubAppBar(title: 'Echange de monnaie'),
      body: Container(
        decoration: BoxDecoration(
          gradient: LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: [palette.shellTop, palette.shellBottom],
          ),
        ),
        child: Stack(
          children: [
            Positioned.fill(
              child: IgnorePointer(
                child: MbongoMoneyParticles(
                  color: palette.accentStrong,
                  count: 14,
                  opacity: 0.08,
                  height: 0,
                ),
              ),
            ),
            SafeArea(
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  _buildHeaderCard(),
                  const SizedBox(height: 18),
                  if (selectedWallet == null)
                    Text("Solde source $fromCurrency indisponible",
                        style: const TextStyle(color: AppColors.textSoft)),
                  if (selectedWallet != null) ...[
                    const Text(
                      "Portefeuille source",
                      style: TextStyle(
                        color: AppColors.text,
                        fontSize: 18,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    const SizedBox(height: 14),
                    WalletCard(
                      wallet: selectedWallet,
                      gradient: selectedWallet.currency == "CDF"
                          ? palette.cardGradient
                          : [palette.cardGradient.first, palette.accentStrong],
                    ),
                  ],
                  const SizedBox(height: 18),
                  _buildSectionCard(
                    title: "Parametres d'echange",
                    icon: Icons.currency_exchange_rounded,
                    child: Column(
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: _currencyBox(
                                label: "De",
                                value: fromCurrency,
                                color: fromCurrency == 'CDF'
                                    ? palette.accent
                                    : palette.accentStrong,
                              ),
                            ),
                            const SizedBox(width: 10),
                            GestureDetector(
                              onTap: _switchCurrencies,
                              child: Container(
                                width: 54,
                                height: 54,
                                decoration: BoxDecoration(
                                  color: palette.accent.withValues(alpha: 0.12),
                                  borderRadius: BorderRadius.circular(16),
                                ),
                                child: Icon(
                                  Icons.swap_horiz_rounded,
                                  color: palette.accent,
                                ),
                              ),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: _currencyBox(
                                label: "Vers",
                                value: toCurrency,
                                color: toCurrency == 'CDF'
                                    ? palette.accent
                                    : palette.accentStrong,
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 14),
                        TextField(
                          controller: amountController,
                          keyboardType: const TextInputType.numberWithOptions(
                            decimal: true,
                          ),
                          onChanged: (_) => setState(() {}),
                          style: const TextStyle(
                            color: AppColors.text,
                            fontWeight: FontWeight.w700,
                          ),
                          decoration: InputDecoration(
                            filled: true,
                            fillColor: palette.panel,
                            labelText: "Montant a echanger",
                            hintText: "Ex: 10000",
                            labelStyle: const TextStyle(color: AppColors.muted),
                            hintStyle: const TextStyle(color: AppColors.muted),
                            prefixIcon: Container(
                              width: 80,
                              alignment: Alignment.center,
                              child: Text(
                                Money.symbol(fromCurrency),
                                style: TextStyle(
                                  color: fromCurrency == 'CDF'
                                      ? palette.accent
                                      : palette.accentStrong,
                                  fontWeight: FontWeight.w900,
                                  fontSize: 18,
                                ),
                              ),
                            ),
                            enabledBorder: OutlineInputBorder(
                              borderRadius: BorderRadius.circular(18),
                              borderSide: BorderSide(
                                color: AppColors.border.withValues(alpha: 0.24),
                              ),
                            ),
                            focusedBorder: OutlineInputBorder(
                              borderRadius: BorderRadius.circular(18),
                              borderSide: BorderSide(
                                color: palette.accent,
                                width: 1.4,
                              ),
                            ),
                          ),
                        ),
                        const SizedBox(height: 14),
                        Container(
                          width: double.infinity,
                          padding: const EdgeInsets.all(14),
                          decoration: BoxDecoration(
                            color: palette.panelAlt,
                            borderRadius: BorderRadius.circular(18),
                            border: Border.all(color: AppColors.border),
                          ),
                          child: Row(
                            children: [
                              Icon(
                                Icons.trending_up_rounded,
                                color: palette.accentStrong,
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: Text(
                                  "Taux appliqué : ${_rateText()}${_referenceRate == null ? '' : '\nRéférence indicative : 1 USD = ${_referenceRate!.toStringAsFixed(2)} FC'}",
                                  style: const TextStyle(
                                    color: AppColors.darkText,
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 16),
                  _buildPreviewCard(amount, converted),
                  const SizedBox(height: 18),
                  SizedBox(
                    width: double.infinity,
                    child: ElevatedButton(
                      onPressed: isLoading ? null : _submit,
                      style: ElevatedButton.styleFrom(
                        backgroundColor: palette.accentStrong,
                      ),
                      child: isLoading
                          ? const SizedBox(
                              width: 22,
                              height: 22,
                              child: CircularProgressIndicator(
                                strokeWidth: 2.4,
                                color: Colors.white,
                              ),
                            )
                          : const Text("Valider l'echange"),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildHeaderCard() {
    final palette = MbongoThemeController.current;
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          colors: palette.bannerGradient,
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(26),
        boxShadow: [
          BoxShadow(
            color: palette.glow.withValues(alpha: 0.20),
            blurRadius: 20,
            offset: const Offset(0, 9),
          ),
        ],
      ),
      child: Stack(
        children: [
          Positioned.fill(
            child: ClipRRect(
              borderRadius: BorderRadius.circular(26),
              child: MbongoMoneyParticles(
                color: Colors.white,
                count: 14,
                opacity: 0.07,
              ),
            ),
          ),
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Icon(Icons.currency_exchange_rounded,
                      color: palette.accentStrong),
                  SizedBox(width: 8),
                  Text(
                    "MBONGO Change",
                    style: TextStyle(
                      color: Colors.white,
                      fontSize: 20,
                      fontWeight: FontWeight.w900,
                    ),
                  ),
                ],
              ),
              SizedBox(height: 12),
              Text(
                "Conversion de devises",
                style: TextStyle(
                  color: Colors.white,
                  fontSize: 24,
                  fontWeight: FontWeight.w900,
                ),
              ),
              SizedBox(height: 6),
              Text(
                "Echangez vos CDF contre des USD ou l'inverse, au taux officiel MBONGO. La conversion est instantanee entre vos deux portefeuilles. Consultez le taux applique avant de valider.",
                style: TextStyle(
                  color: Color(0xFFE8EEF8),
                  fontSize: 13.5,
                  fontWeight: FontWeight.w500,
                  height: 1.35,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildSectionCard({
    required String title,
    required IconData icon,
    required Widget child,
  }) {
    final palette = MbongoThemeController.current;
    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: palette.panelAlt,
        borderRadius: BorderRadius.circular(22),
        border: Border.all(color: AppColors.border.withValues(alpha: 0.24)),
        boxShadow: const [
          BoxShadow(
            color: AppColors.shadow,
            blurRadius: 14,
            offset: Offset(0, 7),
          ),
        ],
      ),
      child: Column(
        children: [
          Row(
            children: [
              Icon(icon, color: palette.accent),
              const SizedBox(width: 8),
              Text(
                title,
                style: const TextStyle(
                  color: AppColors.darkText,
                  fontSize: 16,
                  fontWeight: FontWeight.w800,
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          child,
        ],
      ),
    );
  }

  Widget _currencyBox({
    required String label,
    required String value,
    required Color color,
  }) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
      decoration: BoxDecoration(
        color: MbongoThemeController.current.panelAlt,
        borderRadius: BorderRadius.circular(18),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            label,
            style: const TextStyle(
              color: AppColors.muted,
              fontSize: 12,
              fontWeight: FontWeight.w600,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            value,
            style: TextStyle(
              color: color,
              fontSize: 18,
              fontWeight: FontWeight.w900,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildPreviewCard(double amount, double converted) {
    final palette = MbongoThemeController.current;
    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: palette.panel,
        borderRadius: BorderRadius.circular(24),
        border: Border.all(color: AppColors.border),
      ),
      child: Column(
        children: [
          const Row(
            children: [
              Icon(Icons.visibility_rounded, color: AppColors.gold),
              SizedBox(width: 8),
              Text(
                "Apercu de l'operation",
                style: TextStyle(
                  color: AppColors.darkText,
                  fontWeight: FontWeight.w800,
                  fontSize: 16,
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          Row(
            children: [
              Expanded(
                child: _previewBox(
                  "Montant envoye",
                  "${Money.symbol(fromCurrency)} ${amount.toStringAsFixed(2)}",
                  fromCurrency == 'CDF' ? palette.accent : palette.accentStrong,
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: _previewBox(
                  "Montant recu",
                  _ratesReady
                      ? "${Money.symbol(toCurrency)} ${converted.toStringAsFixed(2)}"
                      : "—",
                  toCurrency == 'CDF' ? palette.accent : palette.accentStrong,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _previewBox(String title, String value, Color color) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: MbongoThemeController.current.panelAlt,
        borderRadius: BorderRadius.circular(18),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            title,
            style: const TextStyle(
              color: AppColors.muted,
              fontSize: 12.5,
              fontWeight: FontWeight.w600,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            value,
            style: TextStyle(
              color: color,
              fontSize: 16,
              fontWeight: FontWeight.w900,
            ),
          ),
        ],
      ),
    );
  }
}
