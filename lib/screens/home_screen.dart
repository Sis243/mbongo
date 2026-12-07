import '../widgets/home/home_overview.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../core/theme/app_colors.dart';
import '../core/theme/mbongo_theme.dart';
import '../features/auth/presentation/auth_notifier.dart';
import '../features/notifications/presentation/notifications_provider.dart';
import '../features/wallet/presentation/wallet_notifier.dart';
import '../models/service_item.dart';
import 'airtime/buy_airtime_screen.dart';
import 'appro/appro_mbongo_screen.dart';
import 'cards/virtual_cards_screen.dart';
import 'exchange/exchange_money_screen.dart';
import 'login_screen.dart';
import 'exchange_rates/exchange_rates_screen.dart';
import 'notifications/notifications_screen.dart';
import 'request_money/request_money_screen.dart';
import 'transactions_screen.dart';
import 'transfer/send_money_screen.dart';
import 'merchant/merchant_payment_screen.dart';
import 'wallet/wallet_screen.dart';
import 'tv/tv_subscription_screen.dart';
import 'withdraw/withdraw_screen.dart';
import 'bill_pay/bill_pay_screen.dart';
import 'profile/share_profile_screen.dart';
import 'qr/qr_scan_router.dart';
import 'savings/savings_screen.dart';
import 'referral/referral_screen.dart';
import 'tontine/tontine_screen.dart';
import 'analytics/analytics_screen.dart';
import '../services/kyc_guard_service.dart';
import 'profile/kyc_status_screen.dart';

class HomeScreen extends ConsumerStatefulWidget {
  const HomeScreen({super.key});

  @override
  ConsumerState<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends ConsumerState<HomeScreen> {
  @override
  Widget build(BuildContext context) {
    final walletAsync = ref.watch(walletProvider);
    final currentUser = ref.watch(authProvider).valueOrNull;

    final services = <ServiceItem>[
      ServiceItem(title: 'Envoyer', icon: Icons.send_rounded),
      ServiceItem(title: 'Demander', icon: Icons.request_quote_rounded),
      ServiceItem(title: 'Changer', icon: Icons.currency_exchange_rounded),
      ServiceItem(title: 'Retirer', icon: Icons.download_rounded, isNew: true),
      ServiceItem(title: 'Mes cartes', icon: Icons.credit_card_rounded),
      ServiceItem(title: 'Unites', icon: Icons.phone_android_rounded),
      ServiceItem(title: 'Abonnement TV', icon: Icons.tv_rounded),
      ServiceItem(title: 'Deposer', icon: Icons.account_balance_wallet_rounded),
      ServiceItem(
          title: 'Taux de change', icon: Icons.currency_exchange_rounded),
      ServiceItem(title: 'Payer', icon: Icons.storefront_rounded, isNew: true),
      ServiceItem(
          title: 'Factures', icon: Icons.receipt_long_rounded, isNew: true),
      ServiceItem(
          title: 'Scanner QR',
          icon: Icons.qr_code_scanner_rounded,
          isNew: true),
      ServiceItem(title: 'Mon QR', icon: Icons.qr_code_rounded),
      ServiceItem(title: 'Épargne', icon: Icons.savings_rounded, isNew: true),
      ServiceItem(title: 'Parrainage', icon: Icons.group_add_rounded),
      ServiceItem(title: 'Likelemba', icon: Icons.handshake_rounded, isNew: true),
      ServiceItem(
          title: 'Analytics', icon: Icons.bar_chart_rounded, isNew: true),
    ];

    final candidate = walletAsync.valueOrNull;
    final wallet = candidate?.ownerId == currentUser?.id ? candidate : null;
    return HomeOverview(
      name: currentUser?.name ?? 'Client',
      balance: wallet?.balanceFor('CDF'),
      usdBalance: wallet?.balanceFor('USD'),
      currency: wallet?.currency ?? 'CDF',
      loading: walletAsync.isLoading,
      error: walletAsync.hasError || (wallet == null && !walletAsync.isLoading)
          ? 'Impossible d’actualiser votre portefeuille.'
          : wallet?.fromCache == true
              ? 'Derniers soldes enregistrés. Actualisation indisponible.'
              : wallet?.transactionsKnown == false ? 'Historique indisponible. Les soldes ont été actualisés.' : null,
      unreadCount: ref.watch(unreadCountProvider),
      services: services,
      transactionsUnavailable: wallet?.transactionsKnown == false || walletAsync.hasError,
      transactions:
          wallet?.transactions.take(4).map((t) => t.toMap()).toList() ?? [],
      onRefresh: () => ref.read(walletProvider.notifier).refresh(),
      onService: _onServiceTap,
      onHistory: () => Navigator.push(context,
          MaterialPageRoute(builder: (_) => const TransactionsScreen())),
      onNotifications: () => Navigator.push(context,
          MaterialPageRoute(builder: (_) => const NotificationsScreen())),
      onMenu: () => _showQuickMenu(context, ref),
    );
  }

  Future<void> _showQuickMenu(BuildContext context, WidgetRef ref) async {
    await showModalBottomSheet<void>(
      context: context,
      backgroundColor: Colors.transparent,
      builder: (_) {
        final palette = MbongoThemeController.current;
        return Container(
          margin: const EdgeInsets.all(12),
          padding: const EdgeInsets.all(18),
          decoration: BoxDecoration(
            color: palette.panel,
            borderRadius: BorderRadius.circular(22),
            border: Border.all(color: AppColors.border),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              _menuAction(context, 'Historique', Icons.history_rounded, () {
                Navigator.pop(context);
                Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => const TransactionsScreen()),
                );
              }),
              _menuAction(context, 'Portefeuille', Icons.wallet_rounded, () {
                Navigator.pop(context);
                Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => const WalletScreen()),
                );
              }),
              _menuAction(context, 'Deconnexion', Icons.logout_rounded,
                  () async {
                Navigator.pop(context);
                await ref.read(authProvider.notifier).logout();
                if (!context.mounted) return;
                Navigator.of(context).pushAndRemoveUntil(
                  MaterialPageRoute(builder: (_) => const LoginScreen()),
                  (route) => false,
                );
              }),
            ],
          ),
        );
      },
    );
  }

  Widget _menuAction(
    BuildContext context,
    String label,
    IconData icon,
    VoidCallback onTap,
  ) {
    final isLogout = label == 'Deconnexion';
    final accent =
        isLogout ? AppColors.red : MbongoThemeController.current.accent;

    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      decoration: BoxDecoration(
        color: Theme.of(context).colorScheme.surface,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(
          color: accent.withValues(alpha: 0.22),
        ),
      ),
      child: ListTile(
        onTap: onTap,
        contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 2),
        leading: Icon(icon, color: accent),
        title: Text(
          label,
          style: TextStyle(
            color: Theme.of(context).colorScheme.onSurface,
            fontWeight: FontWeight.w800,
          ),
        ),
        trailing: Icon(
          Icons.chevron_right_rounded,
          color: isLogout ? const Color(0xFFFFC7CE) : AppColors.textSoft,
        ),
      ),
    );
  }

  Widget? _screenForService(String title) {
    if (title.contains('Envoyer')) return const SendMoneyScreen();
    if (title.contains('Demander')) return const RequestMoneyScreen();
    if (title.contains('Changer')) return const ExchangeMoneyScreen();
    if (title.contains('Retirer')) return const WithdrawScreen();
    if (title.contains('cartes')) return const VirtualCardsScreen();
    if (title.contains('Unites')) return const BuyAirtimeScreen();
    if (title.contains('TV')) return const TvSubscriptionScreen();
    if (title.contains('Deposer')) return const ApproMbongoScreen();

    if (title.contains('Taux')) return const ExchangeRatesScreen();
    if (title.contains('Payer')) return const MerchantPaymentScreen();
    if (title.contains('Factures')) return const BillPayScreen();
    if (title.contains('Mon QR')) return const ShareProfileScreen();
    if (title.contains('Épargne')) return const SavingsScreen();
    if (title.contains('Parrainage')) return const ReferralScreen();
    if (title.contains('Likelemba')) return const TontineScreen();
    if (title.contains('Analytics')) return const AnalyticsScreen();
    return null;
  }

  void _showKycBlock(String message) {
    showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      builder: (sheetContext) {
        final colors = Theme.of(sheetContext).colorScheme;
        return SafeArea(
            child: Padding(
                padding: const EdgeInsets.fromLTRB(24, 8, 24, 24),
                child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(children: [
                        Icon(Icons.verified_user_outlined,
                            color: colors.primary),
                        const SizedBox(width: 10),
                        Expanded(
                            child: Text('Vérifiez votre identité',
                                style: TextStyle(
                                    color: colors.onSurface,
                                    fontSize: 18,
                                    fontWeight: FontWeight.w600)))
                      ]),
                      const SizedBox(height: 12),
                      Text(message,
                          style: TextStyle(
                              color: colors.onSurfaceVariant,
                              fontSize: 14,
                              height: 1.5)),
                      const SizedBox(height: 20),
                      ElevatedButton(
                          onPressed: () {
                            Navigator.pop(sheetContext);
                            Navigator.push(
                                context,
                                MaterialPageRoute(
                                    builder: (_) => const KycStatusScreen()));
                          },
                          child: const Text('Voir mon dossier KYC')),
                      const SizedBox(height: 8),
                      SizedBox(
                          width: double.infinity,
                          child: TextButton(
                              onPressed: () => Navigator.pop(sheetContext),
                              child: const Text('Fermer'))),
                    ])));
      },
    );
  }

  Future<void> _onServiceTap(String title) async {
    // QR scan : action directe, pas de screen widget
    if (title.contains('Scanner QR')) {
      await scanAndRoute(context);
      return;
    }
    final screen = _screenForService(title);
    if (screen == null) return;

    const infoScreens = ['Taux', 'Mon QR', 'Analytics'];
    final needsKyc = !infoScreens.any((s) => title.contains(s));

    if (needsKyc) {
      final access = await KycGuardService.sensitiveOperationAccess();
      if (!access.allowed) {
        if (!mounted) return;
        _showKycBlock(access.message);
        return;
      }
    }

    if (!mounted) return;
    await Navigator.push(context, MaterialPageRoute(builder: (_) => screen));
  }
}
