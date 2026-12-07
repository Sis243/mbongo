import 'dart:async';

import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import '../providers/pending_tab_provider.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../features/auth/presentation/auth_notifier.dart';
import '../core/theme/app_colors.dart';
import '../features/notifications/presentation/notifications_provider.dart';
import '../services/api_service.dart';
import '../core/theme/mbongo_theme.dart';
import '../widgets/common/inactivity_lock_wrapper.dart';
import 'accounts/accounts_screen.dart';
import 'home_screen.dart';
import 'profile_screen.dart';
import 'wallet/wallet_screen.dart';
import 'business/business_space_gate.dart';
import '../features/business/business_access_provider.dart';

class MainShell extends ConsumerStatefulWidget {
  const MainShell({super.key});

  @override
  ConsumerState<MainShell> createState() => _MainShellState();
}

class _MainShellState extends ConsumerState<MainShell> {
  int currentIndex = 0;
  final Set<int> _visitedTabs = {0};
  bool _isOffline = false;
  bool _showReconnected = false;
  Timer? _reconnectedTimer;
  StreamSubscription<List<ConnectivityResult>>? _connectivitySub;
  StreamSubscription<int>? _notificationNavSub;
  StreamSubscription<void>? _sessionExpiredSub;

  // User mode
  static const _userPages = [
    HomeScreen(),
    AccountsScreen(),
    WalletScreen(),
    ProfileScreen(),
  ];
  static const _userLabels = ['Accueil', 'Comptes', 'Wallet', 'Profil'];
  static const _userIcons = [
    Icons.space_dashboard_rounded,
    Icons.account_balance_rounded,
    Icons.account_balance_wallet_rounded,
    Icons.person_rounded,
  ];

  List<Widget> get pages => _userPages;
  List<String> get labels => _userLabels;
  List<IconData> get icons => _userIcons;

  @override
  void initState() {
    super.initState();
    _notificationNavSub = NotificationNavigation.stream.listen((tab) {
      if (mounted && tab >= 0 && tab < _userPages.length) {
        ref.read(selectedBusinessSpaceProvider.notifier).state = 'CLIENT';
        setState(() {
          currentIndex = tab;
          _visitedTabs.add(tab);
        });
      }
    });
    _sessionExpiredSub =
        ApiService.sessionExpiredStream.listen((_) => _onSessionExpired());
    _checkDeviceSecurity();
    // Delay initial check: some devices briefly report ConnectivityResult.none
    // at startup before the network stack is fully initialized.
    Future.delayed(const Duration(milliseconds: 800), () {
      if (!mounted) return;
      Connectivity().checkConnectivity().then((results) {
        if (!mounted) return;
        final offline = results.isNotEmpty &&
            results.every((r) => r == ConnectivityResult.none);
        if (offline) {
          // Double-check after another second to avoid false positives
          Future.delayed(const Duration(seconds: 1), () {
            if (!mounted) return;
            Connectivity().checkConnectivity().then((r2) {
              if (!mounted) return;
              final stillOffline = r2.isNotEmpty &&
                  r2.every((r) => r == ConnectivityResult.none);
              setState(() => _isOffline = stillOffline);
            });
          });
        } else {
          setState(() => _isOffline = false);
        }
      });
    });
    _connectivitySub = Connectivity().onConnectivityChanged.listen((results) {
      final offline = results.isNotEmpty &&
          results.every((r) => r == ConnectivityResult.none);
      if (!mounted || offline == _isOffline) return;
      if (!offline && _isOffline) {
        setState(() {
          _isOffline = false;
          _showReconnected = true;
        });
        _reconnectedTimer?.cancel();
        _reconnectedTimer = Timer(const Duration(seconds: 2), () {
          if (mounted) setState(() => _showReconnected = false);
        });
      } else {
        setState(() => _isOffline = offline);
      }
    });
  }

  static const _securityChannel = MethodChannel('com.mbongo.app/security');

  Future<void> _checkDeviceSecurity() async {
    try {
      final isRooted =
          await _securityChannel.invokeMethod<bool>('isRooted') ?? false;
      if (!isRooted || !mounted) return;
      await showDialog<void>(
        context: context,
        barrierDismissible: false,
        builder: (_) => AlertDialog(
          title: const Row(
            children: [
              Icon(Icons.warning_amber_rounded, color: Color(0xFFE65100)),
              SizedBox(width: 10),
              Text('Appareil non sécurisé'),
            ],
          ),
          content: const Text(
            'Votre appareil semble être rooté ou modifié.\n\n'
            'Utiliser MBONGO sur un appareil rooté expose vos données financières à des risques de sécurité importants.',
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('Continuer quand même'),
            ),
          ],
        ),
      );
    } catch (_) {}
  }

  Future<void> _onSessionExpired() async {
    await ref.read(authProvider.notifier).logout();
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(
        content: Text('Session expirée. Veuillez vous reconnecter.'),
        backgroundColor: Color(0xFFB00020),
        duration: Duration(seconds: 4),
      ),
    );
    context.go('/auth/login');
  }

  @override
  void dispose() {
    _reconnectedTimer?.cancel();
    _sessionExpiredSub?.cancel();
    _notificationNavSub?.cancel();
    _connectivitySub?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return InactivityLockWrapper(
        child: BusinessSpaceGate(client: _buildClientShell(context)));
  }

  Widget _buildClientShell(BuildContext context) {
    final palette = MbongoThemeController.current;
    final activeText = Theme.of(context).colorScheme.primary;
    final inactiveText = Theme.of(context).colorScheme.onSurfaceVariant;
    final unreadCount = ref.watch(unreadCountProvider);
    return Scaffold(
      backgroundColor: palette.shellBottom,
      floatingActionButton: null,
      body: Stack(
        children: [
          const _ShellBackdrop(),
          SafeArea(
            child: Column(
              children: [
                Expanded(
                  child: IndexedStack(
                    index: currentIndex,
                    children: List.generate(
                        pages.length,
                        (i) => _visitedTabs.contains(i)
                            ? pages[i]
                            : const SizedBox.shrink()),
                  ),
                ),
              ],
            ),
          ),
          if (_isOffline || _showReconnected)
            Positioned(
              top: 0,
              left: 0,
              right: 0,
              child: SafeArea(
                bottom: false,
                child: AnimatedContainer(
                  duration: const Duration(milliseconds: 300),
                  color: _isOffline
                      ? AppColors.red.withValues(alpha: 0.92)
                      : const Color(0xFF1B8C4E).withValues(alpha: 0.93),
                  padding:
                      const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                  child: Row(
                    children: [
                      Icon(
                        _isOffline
                            ? Icons.wifi_off_rounded
                            : Icons.wifi_rounded,
                        color: Colors.white,
                        size: 18,
                      ),
                      const SizedBox(width: 8),
                      Text(
                        _isOffline
                            ? 'Hors ligne — vérifiez votre connexion'
                            : 'Connexion rétablie',
                        style: const TextStyle(
                          color: Colors.white,
                          fontWeight: FontWeight.w700,
                          fontSize: 13,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
        ],
      ),
      bottomNavigationBar: SafeArea(
        top: false,
        child: Container(
          margin: EdgeInsets.zero,
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
          decoration: BoxDecoration(
            color: MbongoThemeController.current.panel,
            border: Border(
                top: BorderSide(
                    color: Theme.of(context).colorScheme.outlineVariant)),
          ),
          child: Row(
            children: List.generate(labels.length, (index) {
              final selected = currentIndex == index;
              return Expanded(
                child: Padding(
                  padding: EdgeInsets.only(
                    right: index == labels.length - 1 ? 0 : 6,
                  ),
                  child: InkWell(
                    borderRadius: BorderRadius.circular(14),
                    onTap: () => setState(() {
                      currentIndex = index;
                      _visitedTabs.add(index);
                    }),
                    child: AnimatedContainer(
                      duration: const Duration(milliseconds: 180),
                      padding: const EdgeInsets.symmetric(
                        horizontal: 6,
                        vertical: 8,
                      ),
                      decoration: BoxDecoration(
                        color: selected
                            ? palette.accent.withValues(alpha: 0.08)
                            : Colors.transparent,
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(
                          color: selected
                              ? palette.accent.withValues(alpha: 0.28)
                              : Colors.transparent,
                        ),
                      ),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Stack(
                            clipBehavior: Clip.none,
                            children: [
                              Icon(
                                icons[index],
                                size: 22,
                                color: selected ? palette.accent : inactiveText,
                              ),
                              if (index == labels.length - 1 && unreadCount > 0)
                                Positioned(
                                  top: -4,
                                  right: -6,
                                  child: Container(
                                    padding: const EdgeInsets.all(3),
                                    decoration: BoxDecoration(
                                      color: AppColors.red,
                                      shape: BoxShape.circle,
                                      border: Border.all(
                                          color: palette.panel, width: 1.5),
                                    ),
                                    constraints: const BoxConstraints(
                                        minWidth: 16, minHeight: 16),
                                    child: Text(
                                      unreadCount > 9 ? '9+' : '$unreadCount',
                                      style: const TextStyle(
                                          color: Colors.white,
                                          fontSize: 9,
                                          fontWeight: FontWeight.w900),
                                      textAlign: TextAlign.center,
                                    ),
                                  ),
                                ),
                            ],
                          ),
                          const SizedBox(height: 6),
                          Text(
                            labels[index],
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              color: selected ? activeText : inactiveText,
                              fontSize: 11.5,
                              fontWeight:
                                  selected ? FontWeight.w600 : FontWeight.w400,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              );
            }),
          ),
        ),
      ),
    );
  }
}

class _ShellBackdrop extends StatelessWidget {
  const _ShellBackdrop();
  @override
  Widget build(BuildContext context) => ColoredBox(
      color: MbongoThemeController.current.shellBottom,
      child: const SizedBox.expand());
}
