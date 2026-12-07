import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:qr_flutter/qr_flutter.dart';
import 'package:share_plus/share_plus.dart';

import '../../core/api/dio_client.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/mbongo_theme.dart';
import '../../core/utils/money.dart';
import '../../features/wallet/presentation/wallet_notifier.dart';
import '../../widgets/cards/wallet_card.dart';
import '../../widgets/common/mbongo_money_particles.dart';
import '../../widgets/common/mbongo_sub_app_bar.dart';
import '../../models/account_model.dart';
import '../../services/payment_link_session.dart';
import 'payment_link_checkout_screen.dart';

class PaymentLinksScreen extends ConsumerStatefulWidget {
  const PaymentLinksScreen({super.key});

  @override
  ConsumerState<PaymentLinksScreen> createState() => _PaymentLinksScreenState();
}

class _PaymentLinksScreenState extends ConsumerState<PaymentLinksScreen> {
  final amountController = TextEditingController();
  final reasonController = TextEditingController();
  String? _generatedLink;
  bool _copied = false;
  bool _saving = false;
  String? _currency;
  String? _loadError;
  List<Map<String, dynamic>> _savedLinks = [];

  @override
  void initState() {
    super.initState();
    _loadSavedLinks();
  }

  @override
  void dispose() {
    amountController.dispose();
    reasonController.dispose();
    super.dispose();
  }

  Future<void> _loadSavedLinks() async {
    try {
      final res = await ref.read(dioClientProvider).get('/payment-links/my');
      final list = (res['links'] as List? ?? [])
          .map((e) => Map<String, dynamic>.from(e as Map))
          .toList();
      if (mounted) {
        setState(() {
          _savedLinks = list;
          _loadError = null;
        });
      }
    } catch (error) {
      if (mounted) setState(() => _loadError = error.toString());
    }
  }

  Future<void> _deleteLink(String id) async {
    try {
      await ref.read(dioClientProvider).delete('/payment-links/$id');
      await _loadSavedLinks();
    } catch (error) {
      if (mounted) _toast(error.toString());
    }
  }

  Future<void> _generate() async {
    if (_saving) return;
    final currency =
        _currency ?? ref.read(walletProvider).valueOrNull?.currency ?? 'CDF';
    final amount = Money.parse(amountController.text);
    final title = reasonController.text.trim();
    if (amount == null || title.isEmpty) {
      _toast('Saisissez un montant valide et un motif.');
      return;
    }
    setState(() => _saving = true);
    try {
      final link = await ref.read(dioClientProvider).post('/payment-links', {
        'title': title,
        'amount': amount,
        'currency': currency,
        'description': title
      });
      if (link['id'] is! String || link['paymentUrl'] is! String) {
        throw StateError('La création du lien n’est pas confirmée.');
      }
      if (!mounted) return;
      setState(() {
        _generatedLink = (link['publicUrl'] ?? link['paymentUrl']) as String;
        _copied = false;
      });
      await _loadSavedLinks();
    } catch (error) {
      if (mounted) _toast(error.toString());
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _openLink() async {
    var enteredLink = '';
    final raw = await showDialog<String>(
        context: context,
        builder: (context) => AlertDialog(
              title: const Text('Payer un lien'),
              content: TextField(
                  onChanged: (value) => enteredLink = value,
                  decoration: const InputDecoration(labelText: 'Lien MBONGO')),
              actions: [
                TextButton(
                    onPressed: () => Navigator.pop(context),
                    child: const Text('Annuler')),
                FilledButton(
                    onPressed: () => Navigator.pop(context, enteredLink),
                    child: const Text('Ouvrir'))
              ],
            ));
    if (raw == null || !mounted) return;
    final id = paymentLinkId(raw);
    if (id == null) {
      _toast('Lien MBONGO invalide ou ancien lien sans identifiant.');
      return;
    }
    await Navigator.push(
        context,
        MaterialPageRoute<void>(
            builder: (_) => PaymentLinkCheckoutScreen(linkId: id)));
    if (mounted) await _loadSavedLinks();
  }

  Future<void> _copyLink() async {
    if (_generatedLink == null) return;
    await Clipboard.setData(ClipboardData(text: _generatedLink!));
    setState(() => _copied = true);
    _toast('Lien copié dans le presse-papier.');
  }

  Future<void> _shareLink() async {
    if (_generatedLink == null) return;
    await Share.share(
      'Paiement MBONGO\n${reasonController.text.trim()}\n\n$_generatedLink',
      subject: 'Lien de paiement MBONGO',
    );
  }

  void _reset() {
    setState(() {
      _generatedLink = null;
      _copied = false;
      amountController.clear();
      reasonController.clear();
    });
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
    final currency = _currency ?? walletData?.currency ?? 'CDF';
    final knownBalance = walletData?.balanceFor(currency);
    final selectedWallet = walletData != null
        ? AccountModel(
            id: walletData.id,
            type: 'Portefeuille $currency',
            currency: currency,
            number: 'MBONGO-$currency',
            balance: knownBalance ?? 0,
            selected: true,
          )
        : AccountModel(
            id: '',
            type: 'Portefeuille CDF',
            currency: 'CDF',
            number: 'MBONGO-CDF',
            balance: 0,
            selected: true,
          );

    return Scaffold(
      backgroundColor: palette.shellBottom,
      appBar: MbongoSubAppBar(title: 'Lien de paiement'),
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
                  color: palette.accent,
                  count: 14,
                  opacity: 0.08,
                  height: 0,
                ),
              ),
            ),
            SafeArea(
              child: RefreshIndicator(
                  onRefresh: _loadSavedLinks,
                  child: ListView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: const EdgeInsets.all(16),
                    children: [
                      _buildHeaderCard(palette),
                      TextButton.icon(
                          onPressed: _openLink,
                          icon: const Icon(Icons.payment),
                          label: const Text('Payer un lien reçu')),
                      if (_loadError != null)
                        Text(_loadError!,
                            style: const TextStyle(color: Colors.red)),
                      const SizedBox(height: 18),
                      const Text(
                        'Portefeuille selectionne',
                        style: TextStyle(
                          color: AppColors.text,
                          fontSize: 18,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      const SizedBox(height: 14),
                      if (knownBalance != null)
                        WalletCard(
                          wallet: selectedWallet,
                          gradient: selectedWallet.currency == 'CDF'
                              ? palette.cardGradient
                              : [
                                  palette.cardGradient.first,
                                  palette.accentStrong
                                ],
                        ),
                      if (knownBalance == null)
                        const Text('Solde indisponible'),
                      const SizedBox(height: 18),
                      if (_generatedLink == null) ...[
                        DropdownButtonFormField<String>(
                            initialValue: currency,
                            decoration: const InputDecoration(
                                labelText: 'Devise du lien'),
                            items: const [
                              DropdownMenuItem(
                                  value: 'CDF', child: Text('CDF')),
                              DropdownMenuItem(value: 'USD', child: Text('USD'))
                            ],
                            onChanged: _saving
                                ? null
                                : (value) => setState(() {
                                      _currency = value;
                                      amountController.clear();
                                    })),
                        const SizedBox(height: 14),
                        _buildFormCard(palette, currency),
                        const SizedBox(height: 18),
                        ElevatedButton(
                          onPressed: _saving ? null : _generate,
                          style: ElevatedButton.styleFrom(
                            backgroundColor: palette.accentStrong,
                          ),
                          child:
                              Text(_saving ? 'Création...' : 'Generer le lien'),
                        ),
                      ] else ...[
                        _buildResultCard(palette, currency),
                        const SizedBox(height: 10),
                        Row(children: [
                          Expanded(
                            child: OutlinedButton.icon(
                              onPressed: _copyLink,
                              icon: Icon(
                                  _copied
                                      ? Icons.check_rounded
                                      : Icons.copy_rounded,
                                  size: 18),
                              label: Text(_copied ? 'Copié !' : 'Copier'),
                              style: OutlinedButton.styleFrom(
                                foregroundColor:
                                    _copied ? AppColors.green : palette.accent,
                                side: BorderSide(
                                    color: _copied
                                        ? AppColors.green
                                        : palette.accent),
                              ),
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: OutlinedButton(
                              onPressed: _reset,
                              child: const Text('Nouveau lien'),
                            ),
                          ),
                        ]),
                      ],
                      const SizedBox(height: 18),
                      _buildInfoCard(palette),
                      if (_savedLinks.isNotEmpty) ...[
                        const SizedBox(height: 24),
                        const Text(
                          'Liens sauvegardés',
                          style: TextStyle(
                              color: AppColors.text,
                              fontSize: 18,
                              fontWeight: FontWeight.w800),
                        ),
                        const SizedBox(height: 12),
                        ..._savedLinks.map((link) => _SavedLinkTile(
                              link: link,
                              palette: palette,
                              onDelete: () => _deleteLink(link['id'] as String),
                              onShare: () => Share.share(
                                'Paiement MBONGO\n${link['title'] ?? ''}\n\n${link['publicUrl'] ?? link['paymentUrl'] ?? ''}',
                                subject: 'Lien de paiement MBONGO',
                              ),
                            )),
                      ],
                    ],
                  )),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildHeaderCard(MbongoThemePalette palette) {
    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          colors: palette.bannerGradient,
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(24),
        boxShadow: [
          BoxShadow(
            color: palette.glow.withValues(alpha: 0.18),
            blurRadius: 18,
            offset: const Offset(0, 8),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(Icons.link_rounded, color: palette.accentStrong),
              const SizedBox(width: 8),
              const Text(
                'Lien de paiement',
                style: TextStyle(
                  color: Colors.white,
                  fontSize: 20,
                  fontWeight: FontWeight.w900,
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          const Text(
            'Recevez de l\'argent',
            style: TextStyle(
              color: Colors.white,
              fontSize: 24,
              fontWeight: FontWeight.w800,
            ),
          ),
          const SizedBox(height: 6),
          const Text(
            'Generez un lien et partagez-le avec un utilisateur MBONGO pour recevoir un paiement depuis son wallet.',
            style: TextStyle(
              color: Color(0xFFE8EEF8),
              fontSize: 13.5,
              fontWeight: FontWeight.w500,
              height: 1.35,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildFormCard(MbongoThemePalette palette, String currency) {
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
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(Icons.tune_rounded, color: palette.accent),
              const SizedBox(width: 8),
              const Text(
                'Parametres du lien',
                style: TextStyle(
                  color: AppColors.darkText,
                  fontSize: 16,
                  fontWeight: FontWeight.w800,
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          TextField(
            controller: amountController,
            enabled: !_saving,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            style: const TextStyle(
              color: AppColors.text,
              fontWeight: FontWeight.w700,
            ),
            decoration: InputDecoration(
              filled: true,
              fillColor: palette.panel,
              labelText: 'Montant',
              hintText: '0.00',
              labelStyle: const TextStyle(color: AppColors.muted),
              hintStyle: const TextStyle(color: AppColors.muted),
              prefixIcon: Container(
                width: 80,
                alignment: Alignment.center,
                child: Text(
                  Money.symbol(currency),
                  style: TextStyle(
                    color: currency == 'CDF'
                        ? palette.accent
                        : palette.accentStrong,
                    fontSize: 18,
                    fontWeight: FontWeight.w800,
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
                borderSide: BorderSide(color: palette.accent, width: 1.4),
              ),
            ),
          ),
          const SizedBox(height: 14),
          TextField(
            controller: reasonController,
            enabled: !_saving,
            maxLines: 2,
            style: const TextStyle(
              color: AppColors.text,
              fontWeight: FontWeight.w700,
            ),
            decoration: InputDecoration(
              filled: true,
              fillColor: palette.panel,
              labelText: 'Motif',
              hintText: 'Ex: Paiement de service, Remboursement...',
              labelStyle: const TextStyle(color: AppColors.muted),
              hintStyle: const TextStyle(color: AppColors.muted),
              prefixIcon:
                  const Icon(Icons.edit_note_rounded, color: AppColors.primary),
              enabledBorder: OutlineInputBorder(
                borderRadius: BorderRadius.circular(18),
                borderSide: BorderSide(
                  color: AppColors.border.withValues(alpha: 0.24),
                ),
              ),
              focusedBorder: OutlineInputBorder(
                borderRadius: BorderRadius.circular(18),
                borderSide: BorderSide(color: palette.accent, width: 1.4),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildResultCard(MbongoThemePalette palette, String currency) {
    final amountText = amountController.text.trim().replaceAll(',', '.');
    final amount = double.tryParse(amountText) ?? 0;

    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: palette.panelAlt,
        borderRadius: BorderRadius.circular(22),
        border: Border.all(color: palette.accent.withValues(alpha: 0.4)),
        boxShadow: [
          BoxShadow(
            color: palette.glow.withValues(alpha: 0.12),
            blurRadius: 16,
            offset: const Offset(0, 6),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: AppColors.green.withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: const Icon(Icons.check_circle_rounded,
                    color: AppColors.green, size: 20),
              ),
              const SizedBox(width: 10),
              const Text(
                'Lien genere avec succes',
                style: TextStyle(
                  color: AppColors.green,
                  fontWeight: FontWeight.w800,
                  fontSize: 15,
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          _detailRow(
              'Montant demande',
              '${Money.symbol(currency)} ${amount.toStringAsFixed(2)}',
              palette),
          const SizedBox(height: 10),
          _detailRow('Motif', reasonController.text.trim(), palette),
          const SizedBox(height: 14),
          const Text(
            'Lien de paiement',
            style: TextStyle(
              color: AppColors.darkMuted,
              fontSize: 12,
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: 6),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: palette.panel,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: palette.accent.withValues(alpha: 0.3)),
            ),
            child: Text(
              _generatedLink!,
              style: TextStyle(
                color: palette.accent,
                fontSize: 12,
                fontWeight: FontWeight.w600,
                fontFamily: 'monospace',
              ),
            ),
          ),
          const SizedBox(height: 14),
          Center(
            child: Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(16),
                border:
                    Border.all(color: palette.accent.withValues(alpha: 0.3)),
              ),
              child: QrImageView(
                data: _generatedLink!,
                version: QrVersions.auto,
                size: 180,
                eyeStyle: const QrEyeStyle(
                    eyeShape: QrEyeShape.square, color: Color(0xFF111111)),
                dataModuleStyle: const QrDataModuleStyle(
                    dataModuleShape: QrDataModuleShape.square,
                    color: Color(0xFF111111)),
              ),
            ),
          ),
          const SizedBox(height: 14),
          SizedBox(
            width: double.infinity,
            child: ElevatedButton.icon(
              onPressed: _shareLink,
              icon: const Icon(Icons.share_rounded),
              label: const Text('Partager le lien'),
              style: ElevatedButton.styleFrom(
                  backgroundColor: palette.accentStrong),
            ),
          ),
        ],
      ),
    );
  }

  Widget _detailRow(String label, String value, MbongoThemePalette palette) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          label,
          style: const TextStyle(
            color: AppColors.darkMuted,
            fontSize: 12,
            fontWeight: FontWeight.w600,
          ),
        ),
        const SizedBox(height: 2),
        Text(
          value,
          style: const TextStyle(
            color: AppColors.darkText,
            fontSize: 15,
            fontWeight: FontWeight.w800,
          ),
        ),
      ],
    );
  }

  Widget _buildInfoCard(MbongoThemePalette palette) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: palette.accent.withValues(alpha: 0.10),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: palette.accent.withValues(alpha: 0.22)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(Icons.info_outline_rounded, color: palette.accent),
          const SizedBox(width: 10),
          const Expanded(
            child: Text(
              'Le lien ouvre un paiement dans MBONGO. Le payeur confirme les frais ; vous recevez le montant demandé. Chaque lien est payable une seule fois.',
              style: TextStyle(
                color: AppColors.text,
                fontSize: 13,
                fontWeight: FontWeight.w600,
                height: 1.4,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _SavedLinkTile extends StatelessWidget {
  final Map<String, dynamic> link;
  final MbongoThemePalette palette;
  final VoidCallback onDelete;
  final VoidCallback onShare;

  const _SavedLinkTile({
    required this.link,
    required this.palette,
    required this.onDelete,
    required this.onShare,
  });

  @override
  Widget build(BuildContext context) {
    final amount = (link['amount'] as num?)?.toDouble() ?? 0.0;
    final currency = link['currency'] as String? ?? 'CDF';
    final title = link['title'] as String? ?? '';
    final status = link['status'] as String? ?? 'ACTIVE';
    final statusLabel = status == 'PAID' && link['settled'] != true
        ? 'Historique non vérifié'
        : status;

    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: palette.panel.withValues(alpha: 0.92),
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: AppColors.border.withValues(alpha: 0.20)),
      ),
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: palette.accentStrong.withValues(alpha: 0.12),
              borderRadius: BorderRadius.circular(12),
            ),
            child:
                Icon(Icons.link_rounded, color: palette.accentStrong, size: 20),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title,
                    style: const TextStyle(
                        color: AppColors.text, fontWeight: FontWeight.w800)),
                Text(
                  '${Money.format(amount, currency)} · $statusLabel${link['receipt'] is Map ? " · ${link['receipt']['reference']}" : ""}',
                  style:
                      const TextStyle(color: AppColors.textSoft, fontSize: 12),
                ),
              ],
            ),
          ),
          IconButton(
            onPressed: onShare,
            icon: const Icon(Icons.share_rounded,
                color: AppColors.textSoft, size: 20),
            tooltip: 'Partager',
          ),
          IconButton(
            onPressed: status == 'ACTIVE' ? onDelete : null,
            icon: const Icon(Icons.delete_outline_rounded,
                color: Colors.redAccent, size: 20),
            tooltip: 'Fermer le lien',
          ),
        ],
      ),
    );
  }
}
