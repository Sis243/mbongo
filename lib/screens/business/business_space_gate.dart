import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../features/business/business_access_provider.dart';
import '../agent/agent_shell.dart';
import '../merchant/merchant_shell.dart';

class BusinessSpaceGate extends ConsumerStatefulWidget {
  const BusinessSpaceGate({super.key, required this.client});
  final Widget client;

  @override
  ConsumerState<BusinessSpaceGate> createState() => _BusinessSpaceGateState();
}

class _BusinessSpaceGateState extends ConsumerState<BusinessSpaceGate>
    with WidgetsBindingObserver {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      ref.invalidate(businessAccessProvider);
    }
  }

  static const labels = {
    'CLIENT': 'Espace client',
    'AGENT': 'Espace agent',
    'MERCHANT': 'Espace marchand'
  };

  @override
  Widget build(BuildContext context) {
    final access = ref.watch(businessAccessProvider);
    final preferred = ref.watch(selectedBusinessSpaceProvider);
    return access.when(
      loading: () => const Scaffold(
          body: Center(
              child: Column(mainAxisSize: MainAxisSize.min, children: [
        CircularProgressIndicator(),
        SizedBox(height: 16),
        Text('Vérification de vos accès…')
      ]))),
      error: (_, __) => Column(children: [
        SafeArea(
            bottom: false,
            child: Material(
                color: Theme.of(context).colorScheme.errorContainer,
                child: Padding(
                    padding: const EdgeInsets.all(12),
                    child: Row(children: [
                      const Expanded(
                          child: Text(
                              'Vos accès professionnels ne peuvent pas être actualisés.')),
                      TextButton(
                          onPressed: () =>
                              ref.invalidate(businessAccessProvider),
                          child: const Text('Réessayer')),
                    ])))),
        Expanded(child: widget.client),
      ]),
      data: (data) {
        final roles = approvedBusinessRoles(data);
        if (roles.length == 1) return widget.client;
        final active = roles.contains(preferred)
            ? preferred!
            : roles.contains('AGENT')
                ? 'AGENT'
                : 'MERCHANT';
        final colors = Theme.of(context).colorScheme;
        return Scaffold(
          body: SafeArea(
              bottom: false,
              child: Column(children: [
                Material(
                    color: colors.surfaceContainerLow,
                    child: Padding(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 16, vertical: 6),
                        child: Row(children: [
                          Icon(
                              active == 'AGENT'
                                  ? Icons.support_agent_rounded
                                  : active == 'MERCHANT'
                                      ? Icons.store_rounded
                                      : Icons.person_outline,
                              color: colors.primary),
                          const SizedBox(width: 10),
                          Expanded(
                              child: Text(labels[active]!,
                                  style: TextStyle(
                                      fontWeight: FontWeight.w800,
                                      color: colors.onSurface))),
                          PopupMenuButton<String>(
                            tooltip: 'Changer d’espace',
                            onSelected: (role) => ref
                                .read(selectedBusinessSpaceProvider.notifier)
                                .state = role,
                            itemBuilder: (_) => [
                              for (final role in roles)
                                PopupMenuItem(
                                    value: role, child: Text(labels[role]!))
                            ],
                            child: Padding(
                                padding: const EdgeInsets.all(10),
                                child: Row(
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      Text('Changer',
                                          style: TextStyle(
                                              color: colors.primary,
                                              fontWeight: FontWeight.w700)),
                                      const SizedBox(width: 4),
                                      Icon(Icons.expand_more,
                                          color: colors.primary)
                                    ])),
                          ),
                        ]))),
                Expanded(
                    child: active == 'AGENT'
                        ? const AgentShell()
                        : active == 'MERCHANT'
                            ? const MerchantShell()
                            : widget.client),
              ])),
        );
      },
    );
  }
}
