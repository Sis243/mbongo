import '../wallet/wallet_balances_panel.dart';
import 'package:flutter/material.dart';
import '../../models/service_item.dart';
import 'service_tile.dart';

/// A presentational home surface: the screen owns network calls and navigation.
/// Keeping it independent also lets us verify the real layout without Firebase.
class HomeOverview extends StatefulWidget {
  final String name;
  final double? balance;
  final String currency;
  final double? usdBalance;
  final bool loading;
  final String? error;
  final bool transactionsUnavailable;
  final int unreadCount;
  final List<ServiceItem> services;
  final List<Map<String, dynamic>> transactions;
  final Future<void> Function() onRefresh;
  final ValueChanged<String> onService;
  final VoidCallback onHistory;
  final VoidCallback onNotifications;
  final VoidCallback onMenu;

  const HomeOverview(
      {super.key,
      required this.name,
      required this.balance,
      required this.currency,
      this.usdBalance,
      required this.loading,
      this.error,
      this.transactionsUnavailable = false,
      required this.unreadCount,
      required this.services,
      required this.transactions,
      required this.onRefresh,
      required this.onService,
      required this.onHistory,
      required this.onNotifications,
      required this.onMenu});

  @override
  State<HomeOverview> createState() => _HomeOverviewState();
}

class _HomeOverviewState extends State<HomeOverview> {
  bool _visible = true;
  bool _allServices = false;
  String _money(num value, String currency) {
    final parts = value.toStringAsFixed(2).split('.');
    final integer = parts.first
        .replaceAllMapped(RegExp(r'(\d)(?=(\d{3})+(?!\d))'), (m) => '${m[1]} ');
    return parts.length == 2 ? '$integer,${parts[1]}' : integer;
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final dark = theme.brightness == Brightness.dark;
    final muted = dark ? const Color(0xFFA6B6C8) : const Color(0xFF627387);
    final border = dark ? const Color(0xFF2D4053) : const Color(0xFFDDE4EB);
    final surface = dark ? const Color(0xFF172432) : Colors.white;
    final ink = dark ? const Color(0xFFE7EDF4) : const Color(0xFF18293D);
    final quickNames = ['Envoyer', 'Deposer', 'Retirer', 'Scanner QR'];
    final quickIcons = [
      Icons.north_east,
      Icons.add,
      Icons.south_west,
      Icons.qr_code_scanner
    ];
    final others =
        widget.services.where((s) => !quickNames.contains(s.title)).toList();
    return ColoredBox(
      color: dark ? const Color(0xFF101A26) : const Color(0xFFF4F6F8),
      child: RefreshIndicator(
          onRefresh: widget.onRefresh,
          child: ListView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.fromLTRB(20, 16, 20, 28),
            children: [
              Row(children: [
                ClipRRect(
                    borderRadius: BorderRadius.circular(8),
                    child: Image.asset('assets/icon/mbongo.png',
                        width: 40, height: 40)),
                const SizedBox(width: 12),
                Expanded(
                    child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                      Text('Bonjour,',
                          style: TextStyle(color: muted, fontSize: 12)),
                      Text(widget.name,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                              color: ink,
                              fontSize: 17,
                              fontWeight: FontWeight.w600)),
                    ])),
                IconButton(
                    tooltip: 'Notifications',
                    onPressed: widget.onNotifications,
                    icon: Badge(
                        isLabelVisible: widget.unreadCount > 0,
                        label: Text('${widget.unreadCount}'),
                        child: Icon(Icons.notifications_none, color: ink))),
                IconButton(
                    tooltip: 'Menu du compte',
                    onPressed: widget.onMenu,
                    icon: Icon(Icons.more_horiz, color: ink)),
              ]),
              const SizedBox(height: 24),
              WalletBalancesPanel(cdfBalance: widget.currency == 'CDF' ? widget.balance : null,
                  usdBalance: widget.usdBalance, visible: _visible, loading: widget.loading,
                  onToggleVisibility: () => setState(() => _visible = !_visible)),
              if (widget.error != null)
                Padding(
                    padding: const EdgeInsets.only(top: 12),
                    child: Semantics(
                        liveRegion: true,
                        child: Container(
                            padding: const EdgeInsets.all(12),
                            decoration: BoxDecoration(
                                color: colors.errorContainer,
                                borderRadius: BorderRadius.circular(8)),
                            child: Row(children: [
                              Icon(Icons.info_outline,
                                  color: colors.onErrorContainer, size: 18),
                              const SizedBox(width: 8),
                              Expanded(
                                  child: Text(widget.error!,
                                      style: TextStyle(
                                          color: colors.onErrorContainer,
                                          fontSize: 12))),
                              TextButton(
                                  onPressed: widget.onRefresh,
                                  child: const Text('Réessayer'))
                            ])))),
              const SizedBox(height: 20),
              Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: List.generate(
                      4,
                      (i) => Expanded(
                          child: GestureDetector(
                              behavior: HitTestBehavior.opaque,
                              onTap: () => widget.onService(quickNames[i]),
                              child: Column(children: [
                                Material(
                                    color: surface,
                                    shape: RoundedRectangleBorder(
                                        borderRadius: BorderRadius.circular(12),
                                        side: BorderSide(color: border)),
                                    child: InkWell(
                                        borderRadius: BorderRadius.circular(12),
                                        onTap: () =>
                                            widget.onService(quickNames[i]),
                                        child: SizedBox(
                                            width: 54,
                                            height: 54,
                                            child: Icon(quickIcons[i],
                                                color: dark
                                                    ? const Color(0xFF9BC3E5)
                                                    : const Color(0xFF174B7E),
                                                size: 23)))),
                                const SizedBox(height: 8),
                                Text(
                                    [
                                      'Envoyer',
                                      'Déposer',
                                      'Retirer',
                                      'Scanner'
                                    ][i],
                                    style: TextStyle(
                                        color: ink,
                                        fontSize: 12,
                                        fontWeight: FontWeight.w500)),
                              ]))))),
              const SizedBox(height: 28),
              Row(children: [
                Expanded(
                    child: Text('Dernières opérations',
                        style: TextStyle(
                            color: ink,
                            fontSize: 16,
                            fontWeight: FontWeight.w600))),
                TextButton(
                    onPressed: widget.onHistory,
                    child:
                        const Text('Tout voir', style: TextStyle(fontSize: 12)))
              ]),
              Container(
                  decoration: BoxDecoration(
                      color: surface,
                      borderRadius: BorderRadius.circular(10),
                      border: Border.all(color: border)),
                  child: widget.transactions.isEmpty
                      ? Padding(
                          padding: const EdgeInsets.all(24),
                          child: Column(children: [
                            Icon(Icons.receipt_long_outlined,
                                color: muted, size: 26),
                            const SizedBox(height: 10),
                            Text(
                                widget.loading
                                    ? 'Chargement des opérations…'
                                    : widget.error != null || widget.transactionsUnavailable
                                        ? 'Historique indisponible.'
                                        : 'Aucune opération pour le moment.',
                                textAlign: TextAlign.center,
                                style: TextStyle(color: muted, fontSize: 13)),
                          ]))
                      : Column(
                          children:
                              List.generate(widget.transactions.length, (i) {
                          final tx = widget.transactions[i];
                          final credit = tx['isCredit'] == true;
                          final currency = (tx['currency'] ?? '').toString();
                          return Column(children: [
                            if (i > 0)
                              Divider(
                                  height: 1,
                                  indent: 16,
                                  endIndent: 16,
                                  color: border),
                            Padding(
                                padding: const EdgeInsets.all(14),
                                child: Row(children: [
                                  Icon(
                                      credit
                                          ? Icons.south_west
                                          : Icons.north_east,
                                      size: 20,
                                      color: credit
                                          ? const Color(0xFF36916D)
                                          : muted),
                                  const SizedBox(width: 12),
                                  Expanded(
                                      child: Column(
                                          crossAxisAlignment:
                                              CrossAxisAlignment.start,
                                          children: [
                                        Text(
                                            (tx['label'] ?? 'Transaction')
                                                .toString(),
                                            maxLines: 2,
                                            overflow: TextOverflow.ellipsis,
                                            style: TextStyle(
                                                color: ink,
                                                fontSize: 13,
                                                fontWeight: FontWeight.w500)),
                                        if (tx['status'] != null &&
                                            tx['status'] != 'SUCCESS')
                                          Text(
                                              tx['status'] == 'FAILED'
                                                  ? 'Échouée'
                                                  : tx['status'] == 'REVERSED'
                                                      ? 'Annulée'
                                                      : 'En attente',
                                              style: TextStyle(
                                                  color: muted,
                                                  fontSize: 11,
                                                  height: 1.5)),
                                      ])),
                                  const SizedBox(width: 8),
                                  Text(
                                      '${credit ? '+' : '−'} ${_money((tx['amount'] ?? 0) as num, currency)}\n$currency',
                                      textAlign: TextAlign.end,
                                      style: TextStyle(
                                          color: ink,
                                          fontSize: 13,
                                          fontWeight: FontWeight.w500,
                                          height: 1.5)),
                                ]))
                          ]);
                        }))),
              const SizedBox(height: 24),
              Row(children: [
                Expanded(
                    child: Text('Services',
                        style: TextStyle(
                            color: ink,
                            fontSize: 16,
                            fontWeight: FontWeight.w600))),
                TextButton(
                    onPressed: () =>
                        setState(() => _allServices = !_allServices),
                    child: Text(_allServices ? 'Réduire' : 'Tous les services',
                        style: const TextStyle(fontSize: 12)))
              ]),
              LayoutBuilder(
                  builder: (context, constraints) => GridView.builder(
                        shrinkWrap: true,
                        physics: const NeverScrollableScrollPhysics(),
                        itemCount: _allServices
                            ? others.length
                            : others.length.clamp(0, 6),
                        gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                            crossAxisCount: constraints.maxWidth < 320 ? 2 : 3,
                            crossAxisSpacing: 10,
                            mainAxisSpacing: 10,
                            mainAxisExtent:
                                MediaQuery.textScalerOf(context).scale(94)),
                        itemBuilder: (context, i) => ServiceTile(
                            item: others[i],
                            iconColor: colors.primary,
                            onTap: () => widget.onService(others[i].title)),
                      )),
            ],
          )),
    );
  }
}
