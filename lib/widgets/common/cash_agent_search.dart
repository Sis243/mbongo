import 'package:flutter/material.dart';
import '../../models/cash_agent_option.dart';

class CashAgentSearch extends StatefulWidget {
  final List<CashAgentOption> agents;
  final CashAgentOption? selected;
  final ValueChanged<CashAgentOption?> onChanged;
  const CashAgentSearch(
      {super.key,
      required this.agents,
      required this.selected,
      required this.onChanged});
  @override
  State<CashAgentSearch> createState() => _CashAgentSearchState();
}

class _CashAgentSearchState extends State<CashAgentSearch> {
  String query = '';
  @override
  Widget build(BuildContext context) {
    final needle = query.trim().toLowerCase();
    final digits = needle.replaceAll(RegExp(r'\D'), '');
    final filtered = widget.agents
        .where((a) =>
            needle.isEmpty ||
            a.name.toLowerCase().contains(needle) ||
            a.code.toLowerCase().contains(needle) ||
            (digits.isNotEmpty &&
                (a.phone ?? '').replaceAll(RegExp(r'\D'), '').contains(
                    digits.startsWith('0') ? digits.substring(1) : digits)))
        .toList();
    return Material(
        type: MaterialType.transparency,
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          TextField(
              onChanged: (value) => setState(() => query = value),
              decoration: const InputDecoration(
                  labelText: 'Rechercher un agent enregistré',
                  hintText: 'Nom, téléphone ou numéro d’agent',
                  prefixIcon: Icon(Icons.search))),
          if (widget.selected != null)
            ListTile(
                leading: const Icon(Icons.check_circle, color: Colors.green),
                title: Text('Agent choisi : ${widget.selected!.name}'),
                subtitle: Text(
                    '${widget.selected!.phone ?? ''} · ${widget.selected!.code}')),
          if (filtered.isEmpty)
            const Padding(
                padding: EdgeInsets.all(12),
                child: Text(
                    'Aucun agent enregistré ne correspond à cette recherche.')),
          for (final a in filtered.take(8))
            ListTile(
                key: ValueKey('cash-agent-${a.id}'),
                leading: const Icon(Icons.support_agent),
                title: Text(a.name),
                subtitle: Text('${a.phone ?? ''} · ${a.code}'),
                selected: widget.selected?.id == a.id,
                onTap: () => widget.onChanged(a)),
          if (filtered.length > 8)
            const Text('Précisez la recherche pour trouver votre agent.'),
          const Text(
              'Ce parcours prépare un retrait en espèces, pas un envoi d’argent.'),
        ]));
  }
}
