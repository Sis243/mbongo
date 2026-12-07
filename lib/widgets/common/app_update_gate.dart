import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../features/auth/presentation/auth_notifier.dart';
import '../../services/update_service.dart';

/// Checks outside individual routes so navigation and role changes cannot
/// create duplicate prompts or lose a mandatory update dialog.
class AppUpdateGate extends ConsumerStatefulWidget {
  final Widget child;
  final GlobalKey<NavigatorState> navigatorKey;
  final bool? enabled;
  final Duration checkInterval;
  final Listenable? navigation;
  final bool Function()? canPrompt;
  const AppUpdateGate(
      {super.key,
      required this.child,
      required this.navigatorKey,
      this.enabled,
      this.navigation,
      this.canPrompt,
      this.checkInterval = const Duration(minutes: 5)});
  @override
  ConsumerState<AppUpdateGate> createState() => _AppUpdateGateState();
}

class _AppUpdateGateState extends ConsumerState<AppUpdateGate>
    with WidgetsBindingObserver {
  final _shown = <String>{};
  DateTime? _lastCheck;
  bool _busy = false;
  bool _ready = false;
  bool _active = true;
  bool _routeReady = true;
  bool get _canPrompt => widget.canPrompt?.call() ?? true;
  bool get _enabled =>
      widget.enabled ??
      (!kIsWeb && defaultTargetPlatform == TargetPlatform.android);

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _routeReady = _canPrompt;
    widget.navigation?.addListener(_routeChanged);
    ref.listenManual(authProvider, (previous, next) {
      _ready = !next.isLoading;
      if (_ready &&
          (previous == null ||
              previous.isLoading ||
              previous.valueOrNull?.id != next.valueOrNull?.id)) {
        _scheduleCheck(force: true);
      }
    }, fireImmediately: true);
  }

  void _routeChanged() {
    final ready = _canPrompt;
    if (ready && !_routeReady) _scheduleCheck(force: true);
    _routeReady = ready;
  }

  @override
  void didUpdateWidget(covariant AppUpdateGate oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.navigation != widget.navigation) {
      oldWidget.navigation?.removeListener(_routeChanged);
      widget.navigation?.addListener(_routeChanged);
      _routeChanged();
    }
  }

  void _scheduleCheck({bool force = false}) {
    if (!_enabled || !_ready || !_canPrompt || !mounted) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) unawaited(_check(force: force));
    });
    WidgetsBinding.instance.ensureVisualUpdate();
  }

  Future<void> _check({required bool force}) async {
    if (_busy || !_active || !_canPrompt || !mounted) return;
    final now = DateTime.now();
    if (!force &&
        _lastCheck != null &&
        now.difference(_lastCheck!) < widget.checkInterval) {
      return;
    }
    _busy = true;
    _lastCheck = now;
    try {
      final info = await ref.read(appUpdateCheckProvider)();
      if (!mounted) return;
      if (!_active || !_ready || !_canPrompt) {
        _lastCheck = null;
        return;
      }
      if (!info.hasUpdate ||
          info.downloadUri == null ||
          _shown.contains(info.promptKey)) {
        return;
      }
      // Authentication may have just redirected the router. Present only
      // after its next frame, otherwise the outgoing page can remove the dialog.
      await WidgetsBinding.instance.endOfFrame;
      if (!mounted) return;
      if (!_active || !_ready || !_canPrompt) {
        _lastCheck = null;
        return;
      }
      final context = widget.navigatorKey.currentState?.overlay?.context;
      if (context == null || !context.mounted) {
        _lastCheck = null;
        return;
      }
      _shown.add(info.promptKey);
      await UpdateService.showUpdateDialog(context, info,
          launch: ref.read(appUpdateLauncherProvider));
    } catch (_) {
      // Offline or an unavailable version service must never block sign-in.
      _lastCheck = null;
    } finally {
      _busy = false;
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    _active = state == AppLifecycleState.resumed;
    if (_active) _scheduleCheck();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    widget.navigation?.removeListener(_routeChanged);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => widget.child;
}
