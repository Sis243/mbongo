import 'dart:math';
import 'package:fl_chart/fl_chart.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../core/api/dio_client.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/mbongo_theme.dart';
import '../../widgets/common/mbongo_sub_app_bar.dart';

final _analyticsProvider = FutureProvider.autoDispose.family<Map<String, dynamic>, int>((ref, months) async {
  final client = ref.read(dioClientProvider);
  final resp = await client.get('/analytics/spending?months=$months');
  return Map<String, dynamic>.from(resp as Map);
});

const _catColors = [
  Color(0xFFF59E0B),
  Color(0xFF10B981),
  Color(0xFF3B82F6),
  Color(0xFFEF4444),
  Color(0xFF8B5CF6),
  Color(0xFF06B6D4),
  Color(0xFFEC4899),
  Color(0xFF84CC16),
  Color(0xFFF97316),
  Color(0xFF14B8A6),
];

class AnalyticsScreen extends ConsumerStatefulWidget {
  const AnalyticsScreen({super.key});

  @override
  ConsumerState<AnalyticsScreen> createState() => _AnalyticsScreenState();
}

class _AnalyticsScreenState extends ConsumerState<AnalyticsScreen> {
  int _months = 3;
  int? _touchedIndex;

  Future<void> _showBudgetSheet(BuildContext context, String category, double? current, {String? budgetId}) async {
    final ctrl = TextEditingController(text: current != null ? current.toStringAsFixed(2) : '');
    final client = ref.read(dioClientProvider);

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) => Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
        child: Container(
          margin: const EdgeInsets.all(12),
          padding: const EdgeInsets.all(20),
          decoration: BoxDecoration(color: MbongoThemeController.current.panel, borderRadius: BorderRadius.circular(22)),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Budget — $category', style: const TextStyle(color: AppColors.text, fontSize: 16, fontWeight: FontWeight.w900)),
              const SizedBox(height: 4),
              const Text('Définissez un plafond mensuel pour cette catégorie.', style: TextStyle(color: AppColors.textSoft, fontSize: 12)),
              const SizedBox(height: 16),
              TextField(
                controller: ctrl,
                autofocus: true,
                keyboardType: TextInputType.number,
                style: const TextStyle(color: AppColors.text, fontSize: 22, fontWeight: FontWeight.w900),
                decoration: InputDecoration(
                  hintText: 'Montant CDF',
                  hintStyle: const TextStyle(color: AppColors.textSoft),
                  suffixText: 'CDF',
                  suffixStyle: const TextStyle(color: AppColors.textSoft, fontWeight: FontWeight.w700),
                  filled: true,
                  fillColor: MbongoThemeController.current.panelAlt,
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide.none),
                ),
              ),
              const SizedBox(height: 16),
              Row(children: [
                if (current != null)
                  Expanded(child: OutlinedButton(
                    style: OutlinedButton.styleFrom(foregroundColor: AppColors.red, side: const BorderSide(color: AppColors.red)),
                    onPressed: () async {
                      Navigator.pop(context);
                      try {
                        // POST with 0 removes the budget (upsert to 0 then delete on backend)
                        await client.post('/analytics/budgets/delete-by-category', {'category': category});
                      } catch (_) {}
                      ref.invalidate(_analyticsProvider);
                    },
                    child: const Text('Supprimer'),
                  )),
                if (current != null) const SizedBox(width: 10),
                Expanded(child: ElevatedButton(
                  style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFFF59E0B), foregroundColor: Colors.black87, padding: const EdgeInsets.symmetric(vertical: 14)),
                  onPressed: () async {
                    final val = double.tryParse(ctrl.text.trim());
                    if (val == null || val < 1) return;
                    Navigator.pop(context);
                    try {
                      await client.post('/analytics/budgets', {'category': category, 'limitAmount': val, 'currency': 'CDF'});
                    } catch (_) {}
                    ref.invalidate(_analyticsProvider);
                  },
                  child: const Text('Enregistrer', style: TextStyle(fontWeight: FontWeight.w900)),
                )),
              ]),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final palette = MbongoThemeController.current;
    final dataAsync = ref.watch(_analyticsProvider(_months));

    return Scaffold(
      backgroundColor: palette.shellBottom,
      appBar: MbongoSubAppBar(title: 'Analytics dépenses'),
      body: Container(
        decoration: BoxDecoration(
          gradient: LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: [palette.shellTop, palette.shellBottom],
          ),
        ),
        child: dataAsync.when(
          loading: () => const Center(child: CircularProgressIndicator(color: Color(0xFFF59E0B))),
          error: (e, _) => Center(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(Icons.wifi_off_rounded, color: AppColors.textSoft, size: 48),
                const SizedBox(height: 12),
                const Text('Erreur de chargement', style: TextStyle(color: AppColors.textSoft, fontWeight: FontWeight.w700)),
                const SizedBox(height: 12),
                ElevatedButton(onPressed: () => ref.refresh(_analyticsProvider(_months)), child: const Text('Réessayer')),
              ],
            ),
          ),
          data: (data) => _buildContent(context, data, palette),
        ),
      ),
    );
  }

  Widget _buildContent(BuildContext context, Map<String, dynamic> data, MbongoThemePalette palette) {
    final fmt = NumberFormat('#,##0.00', 'fr_FR');
    final totalSpent = (data['totalSpent'] as num?)?.toDouble() ?? 0;
    final categories = (data['categories'] as List?)?.cast<Map<String, dynamic>>() ?? [];
    final monthly = (data['monthly'] as List?)?.cast<Map<String, dynamic>>() ?? [];

    return RefreshIndicator(
      color: const Color(0xFFF59E0B),
      onRefresh: () => ref.refresh(_analyticsProvider(_months).future),
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
        children: [
          // Period selector
          _PeriodSelector(
            selected: _months,
            onChanged: (v) => setState(() { _months = v; _touchedIndex = null; }),
          ),
          const SizedBox(height: 16),

          // Total card
          Container(
            padding: const EdgeInsets.all(20),
            decoration: BoxDecoration(
              gradient: const LinearGradient(colors: [Color(0xFF1A0F00), Color(0xFF2D1A00)], begin: Alignment.topLeft, end: Alignment.bottomRight),
              borderRadius: BorderRadius.circular(20),
              border: Border.all(color: const Color(0xFFF59E0B).withValues(alpha: 0.3)),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('Total dépensé', style: TextStyle(color: AppColors.textSoft, fontSize: 12, fontWeight: FontWeight.w700)),
                const SizedBox(height: 8),
                Text('${fmt.format(totalSpent)} CDF', style: const TextStyle(color: AppColors.text, fontSize: 28, fontWeight: FontWeight.w900, letterSpacing: -0.5)),
                Text('sur ${_months == 1 ? "1 mois" : "$_months mois"}', style: const TextStyle(color: AppColors.textSoft, fontSize: 12)),
              ],
            ),
          ),
          const SizedBox(height: 20),

          if (categories.isEmpty)
            Container(
              padding: const EdgeInsets.all(32),
              decoration: BoxDecoration(color: palette.panelAlt, borderRadius: BorderRadius.circular(18)),
              child: const Column(
                children: [
                  Text('📊', style: TextStyle(fontSize: 40)),
                  SizedBox(height: 12),
                  Text('Aucune dépense sur la période', style: TextStyle(color: AppColors.textSoft, fontWeight: FontWeight.w700), textAlign: TextAlign.center),
                ],
              ),
            )
          else ...[
            // Pie chart
            _PieSection(
              categories: categories,
              touchedIndex: _touchedIndex,
              onTouch: (i) => setState(() => _touchedIndex = _touchedIndex == i ? null : i),
              fmt: fmt,
              palette: palette,
            ),
            const SizedBox(height: 20),

            // Category list
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(color: palette.panelAlt, borderRadius: BorderRadius.circular(18), border: Border.all(color: AppColors.border.withValues(alpha: 0.2))),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text('Par catégorie', style: TextStyle(color: AppColors.text, fontSize: 15, fontWeight: FontWeight.w900)),
                  const SizedBox(height: 14),
                  ...categories.asMap().entries.map((e) => _CategoryRow(
                    cat: e.value,
                    color: _catColors[e.key % _catColors.length],
                    fmt: fmt,
                    total: totalSpent,
                    isHighlighted: _touchedIndex == e.key,
                    onTap: () => setState(() => _touchedIndex = _touchedIndex == e.key ? null : e.key),
                    onSetBudget: () => _showBudgetSheet(context, e.value['name']?.toString() ?? '', (e.value['budget'] as num?)?.toDouble(), budgetId: e.value['budgetId']?.toString()),
                  )),
                ],
              ),
            ),
            const SizedBox(height: 20),

            // Monthly bar chart
            if (monthly.length > 1) ...[
              _MonthlyChart(monthly: monthly, palette: palette, fmt: fmt),
              const SizedBox(height: 20),
            ],
          ],
        ],
      ),
    );
  }
}

class _PeriodSelector extends StatelessWidget {
  final int selected;
  final ValueChanged<int> onChanged;
  const _PeriodSelector({required this.selected, required this.onChanged});

  @override
  Widget build(BuildContext context) {
    final palette = MbongoThemeController.current;
    return Row(
      children: [1, 3, 6, 12].map((m) {
        final isSelected = m == selected;
        return Expanded(
          child: GestureDetector(
            onTap: () => onChanged(m),
            child: Container(
              margin: const EdgeInsets.only(right: 6),
              padding: const EdgeInsets.symmetric(vertical: 10),
              decoration: BoxDecoration(
                color: isSelected ? const Color(0xFFF59E0B).withValues(alpha: 0.2) : palette.panelAlt,
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: isSelected ? const Color(0xFFF59E0B) : Colors.transparent),
              ),
              child: Center(child: Text(
                m == 1 ? '1M' : m == 12 ? '1AN' : '${m}M',
                style: TextStyle(
                  color: isSelected ? const Color(0xFFF59E0B) : AppColors.textSoft,
                  fontWeight: FontWeight.w900,
                  fontSize: 13,
                ),
              )),
            ),
          ),
        );
      }).toList(),
    );
  }
}

class _PieSection extends StatelessWidget {
  final List<Map<String, dynamic>> categories;
  final int? touchedIndex;
  final ValueChanged<int> onTouch;
  final NumberFormat fmt;
  final MbongoThemePalette palette;
  const _PieSection({required this.categories, required this.touchedIndex, required this.onTouch, required this.fmt, required this.palette});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(color: palette.panelAlt, borderRadius: BorderRadius.circular(18), border: Border.all(color: AppColors.border.withValues(alpha: 0.2))),
      child: Column(
        children: [
          const Text('Répartition des dépenses', style: TextStyle(color: AppColors.text, fontSize: 15, fontWeight: FontWeight.w900)),
          const SizedBox(height: 20),
          SizedBox(
            height: 200,
            child: PieChart(
              PieChartData(
                pieTouchData: PieTouchData(touchCallback: (event, resp) {
                  if (!event.isInterestedForInteractions) return;
                  onTouch(resp?.touchedSection?.touchedSectionIndex ?? -1);
                }),
                borderData: FlBorderData(show: false),
                sectionsSpace: 3,
                centerSpaceRadius: 50,
                sections: categories.asMap().entries.map((e) {
                  final i = e.key;
                  final cat = e.value;
                  final isTouched = touchedIndex == i;
                  final color = _catColors[i % _catColors.length];
                  final percent = (cat['percent'] as num?)?.toInt() ?? 0;
                  return PieChartSectionData(
                    color: color,
                    value: (cat['amount'] as num?)?.toDouble() ?? 0,
                    title: isTouched ? '$percent%' : percent > 8 ? '$percent%' : '',
                    radius: isTouched ? 80 : 65,
                    titleStyle: TextStyle(color: Colors.white, fontWeight: FontWeight.w900, fontSize: isTouched ? 14 : 11),
                  );
                }).toList(),
              ),
            ),
          ),
          if (touchedIndex != null && touchedIndex! < categories.length) ...[
            const SizedBox(height: 10),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
              decoration: BoxDecoration(
                color: _catColors[touchedIndex! % _catColors.length].withValues(alpha: 0.15),
                borderRadius: BorderRadius.circular(12),
              ),
              child: Text(
                '${categories[touchedIndex!]['name']} — ${fmt.format(categories[touchedIndex!]['amount'])} CDF',
                style: TextStyle(color: _catColors[touchedIndex! % _catColors.length], fontWeight: FontWeight.w800),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class _CategoryRow extends StatelessWidget {
  final Map<String, dynamic> cat;
  final Color color;
  final NumberFormat fmt;
  final double total;
  final bool isHighlighted;
  final VoidCallback onTap;
  final VoidCallback onSetBudget;
  const _CategoryRow({required this.cat, required this.color, required this.fmt, required this.total, required this.isHighlighted, required this.onTap, required this.onSetBudget});

  @override
  Widget build(BuildContext context) {
    final amount = (cat['amount'] as num?)?.toDouble() ?? 0;
    final percent = total > 0 ? (amount / total * 100).round() : 0;
    final barW = total > 0 ? (amount / total).clamp(0.0, 1.0) : 0.0;
    final budget = (cat['budget'] as num?)?.toDouble();
    final budgetPercent = (cat['budgetPercent'] as num?)?.toInt();
    final isOverBudget = budget != null && amount > budget;

    return GestureDetector(
      onTap: onTap,
      child: Container(
        margin: const EdgeInsets.only(bottom: 12),
        padding: isHighlighted ? const EdgeInsets.all(10) : EdgeInsets.zero,
        decoration: isHighlighted ? BoxDecoration(color: color.withValues(alpha: 0.08), borderRadius: BorderRadius.circular(10)) : null,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(children: [
              Container(width: 10, height: 10, decoration: BoxDecoration(color: color, shape: BoxShape.circle)),
              const SizedBox(width: 8),
              Expanded(child: Text(cat['name']?.toString() ?? '', style: const TextStyle(color: AppColors.text, fontWeight: FontWeight.w700, fontSize: 13))),
              if (isOverBudget)
                Container(
                  margin: const EdgeInsets.only(right: 6),
                  padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                  decoration: BoxDecoration(color: AppColors.red.withValues(alpha: 0.15), borderRadius: BorderRadius.circular(6)),
                  child: Text('Dépassé', style: const TextStyle(color: AppColors.red, fontSize: 9, fontWeight: FontWeight.w800)),
                ),
              Text('${fmt.format(amount)} CDF', style: const TextStyle(color: AppColors.text, fontWeight: FontWeight.w900, fontSize: 12)),
              const SizedBox(width: 8),
              Text('$percent%', style: TextStyle(color: color, fontWeight: FontWeight.w800, fontSize: 11)),
              const SizedBox(width: 4),
              GestureDetector(
                onTap: onSetBudget,
                child: Icon(Icons.tune_rounded, size: 15, color: budget != null ? const Color(0xFFF59E0B) : AppColors.textSoft.withValues(alpha: 0.5)),
              ),
            ]),
            const SizedBox(height: 6),
            // Budget progress bar
            if (budget != null) ...[
              LayoutBuilder(builder: (_, c) => Stack(children: [
                Container(height: 6, width: c.maxWidth, decoration: BoxDecoration(color: color.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(3))),
                Container(
                  height: 6,
                  width: (c.maxWidth * (amount / budget).clamp(0.0, 1.0)),
                  decoration: BoxDecoration(color: isOverBudget ? AppColors.red : color, borderRadius: BorderRadius.circular(3)),
                ),
              ])),
              const SizedBox(height: 3),
              Row(children: [
                Text('${fmt.format(amount)} / ${fmt.format(budget)} CDF', style: TextStyle(color: isOverBudget ? AppColors.red : AppColors.textSoft, fontSize: 10)),
                const Spacer(),
                Text('$budgetPercent%', style: TextStyle(color: isOverBudget ? AppColors.red : AppColors.textSoft, fontSize: 10, fontWeight: FontWeight.w700)),
              ]),
            ] else
              LayoutBuilder(builder: (_, c) => Stack(children: [
                Container(height: 4, width: c.maxWidth, decoration: BoxDecoration(color: color.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(2))),
                Container(height: 4, width: c.maxWidth * barW, decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(2))),
              ])),
          ],
        ),
      ),
    );
  }
}

class _MonthlyChart extends StatelessWidget {
  final List<Map<String, dynamic>> monthly;
  final MbongoThemePalette palette;
  final NumberFormat fmt;
  const _MonthlyChart({required this.monthly, required this.palette, required this.fmt});

  @override
  Widget build(BuildContext context) {
    final values = monthly.map((m) => (m['amount'] as num?)?.toDouble() ?? 0).toList();
    final maxVal = values.fold<double>(0, max);

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(color: palette.panelAlt, borderRadius: BorderRadius.circular(18), border: Border.all(color: AppColors.border.withValues(alpha: 0.2))),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Row(children: [
            Icon(Icons.bar_chart_rounded, color: Color(0xFFF59E0B), size: 18),
            SizedBox(width: 8),
            Text('Évolution mensuelle', style: TextStyle(color: AppColors.text, fontSize: 15, fontWeight: FontWeight.w900)),
          ]),
          const SizedBox(height: 18),
          SizedBox(
            height: 160,
            child: BarChart(BarChartData(
              maxY: maxVal <= 0 ? 10 : maxVal * 1.2,
              gridData: FlGridData(
                show: true,
                drawVerticalLine: false,
                getDrawingHorizontalLine: (_) => FlLine(color: AppColors.border.withValues(alpha: 0.15), strokeWidth: 1),
              ),
              borderData: FlBorderData(show: false),
              titlesData: FlTitlesData(
                leftTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
                rightTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
                topTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
                bottomTitles: AxisTitles(
                  sideTitles: SideTitles(
                    showTitles: true,
                    getTitlesWidget: (value, _) {
                      final i = value.toInt();
                      if (i < 0 || i >= monthly.length) return const SizedBox();
                      final parts = monthly[i]['month']?.toString().split('-') ?? [];
                      final label = parts.length == 2 ? '${parts[1]}/${parts[0].substring(2)}' : '';
                      return Padding(padding: const EdgeInsets.only(top: 4), child: Text(label, style: const TextStyle(color: AppColors.textSoft, fontSize: 9, fontWeight: FontWeight.w700)));
                    },
                  ),
                ),
              ),
              barGroups: List.generate(monthly.length, (i) => BarChartGroupData(x: i, barRods: [
                BarChartRodData(
                  toY: values[i],
                  color: const Color(0xFFF59E0B),
                  width: 22,
                  borderRadius: BorderRadius.circular(6),
                  backDrawRodData: BackgroundBarChartRodData(show: true, toY: maxVal <= 0 ? 10 : maxVal * 1.2, color: const Color(0xFFF59E0B).withValues(alpha: 0.07)),
                ),
              ])),
            )),
          ),
        ],
      ),
    );
  }
}
