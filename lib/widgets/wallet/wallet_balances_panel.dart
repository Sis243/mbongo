import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

class WalletBalancesPanel extends StatelessWidget {
  final double? cdfBalance;
  final double? usdBalance;
  final bool visible;
  final bool loading;
  final VoidCallback onToggleVisibility;

  const WalletBalancesPanel({super.key, required this.cdfBalance,
    required this.usdBalance, required this.visible, required this.loading,
    required this.onToggleVisibility});

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.fromLTRB(20, 12, 20, 20),
    decoration: BoxDecoration(color: const Color(0xFF173F64), borderRadius: BorderRadius.circular(12)),
    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Row(children: [
        const Expanded(child: Text('Soldes disponibles', style: TextStyle(color: Color(0xFFD0DEEB), fontSize: 13))),
        IconButton(tooltip: visible ? 'Masquer les soldes' : 'Afficher les soldes',
          onPressed: onToggleVisibility,
          icon: Icon(visible ? Icons.visibility_outlined : Icons.visibility_off_outlined, color: const Color(0xFFD0DEEB), size: 20)),
      ]),
      if (loading) const Padding(padding: EdgeInsets.only(bottom: 10), child: LinearProgressIndicator(minHeight: 2)),
      for (final currency in ['CDF', 'USD']) ...[
        if (currency == 'USD') const Padding(padding: EdgeInsets.symmetric(vertical: 12), child: Divider(color: Color(0xFF456580), height: 1)),
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Padding(padding: const EdgeInsets.only(top: 7, right: 12), child: Text(currency, style: const TextStyle(color: Color(0xFFD0DEEB), fontSize: 14))),
          Expanded(child: Builder(builder: (_) {
            final value = currency == 'CDF' ? cdfBalance : usdBalance;
            final available = value != null && value.isFinite;
            final format = NumberFormat('#,##0.00', 'fr_FR');
            return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(!visible ? '••••••' : available ? format.format(value).replaceAll('\u202f', ' ').replaceAll('\u00a0', ' ') : '—',
                key: ValueKey('balance-$currency'), style: const TextStyle(color: Colors.white, fontSize: 28, fontWeight: FontWeight.w600)),
              if (!available && !loading && visible) const Text('Solde indisponible', style: TextStyle(color: Color(0xFFD0DEEB), fontSize: 12)),
            ]);
          })),
        ]),
      ],
    ]),
  );
}
