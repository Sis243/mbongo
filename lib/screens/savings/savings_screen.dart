import 'package:flutter/material.dart';
import 'dart:math';
import '../../core/utils/money.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../core/api/dio_client.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/mbongo_theme.dart';
import '../../features/wallet/presentation/wallet_notifier.dart';
import '../../widgets/common/app_scaffold.dart';
import '../../widgets/common/community_finance.dart';

// ─── Provider ───────────────────────────────────────────────────────────────

final _goalsProvider =
    FutureProvider.autoDispose<List<Map<String, dynamic>>>((ref) async {
  final resp = await ref.read(dioClientProvider).get('/savings-goals');
  final list = resp['data'];
  if (list is List) {
    return list.map((e) => Map<String, dynamic>.from(e as Map)).toList();
  }
  return [];
});

// ─── Screen ─────────────────────────────────────────────────────────────────

class SavingsScreen extends ConsumerWidget {
  const SavingsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final palette = MbongoThemeController.current;
    final goalsAsync = ref.watch(_goalsProvider);

    return AppScaffold(
      title: 'Épargne sur objectif',
      actions: [
        IconButton(
          icon: const Icon(Icons.add_rounded),
          onPressed: () => _showCreateSheet(context, ref),
        ),
      ],
      child: goalsAsync.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => Center(
            child: Text('Erreur : $e',
                style: const TextStyle(color: AppColors.red))),
        data: (goals) => goals.isEmpty
            ? _buildEmpty(context, ref, palette)
            : _buildList(context, ref, goals, palette),
      ),
    );
  }

  Widget _buildEmpty(
      BuildContext context, WidgetRef ref, MbongoThemePalette palette) {
    return SingleChildScrollView(
      child: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const CommunityHero(
                eyebrow: 'Épargne personnelle',
                title: 'Vos projets\nprennent forme.',
                subtitle:
                    'Un voyage, une maison, des études. Avancez à votre rythme, un versement à la fois.',
                icon: Icons.auto_awesome_rounded,
                accent: savingsAccent),
            const SizedBox(height: 32),
            Container(
              width: 80,
              height: 80,
              decoration: BoxDecoration(
                color: const Color(0xFF00C853).withValues(alpha: 0.12),
                borderRadius: BorderRadius.circular(24),
              ),
              child: const Icon(Icons.savings_rounded,
                  color: Color(0xFF00C853), size: 40),
            ),
            const SizedBox(height: 20),
            const Text('Aucun objectif d\'épargne',
                style: TextStyle(
                    color: AppColors.text,
                    fontSize: 20,
                    fontWeight: FontWeight.w900)),
            const SizedBox(height: 10),
            const Text(
              'Créez un objectif pour mettre de l\'argent de côté et suivre votre progression.',
              textAlign: TextAlign.center,
              style: TextStyle(
                  color: AppColors.textSoft, fontSize: 14, height: 1.5),
            ),
            const SizedBox(height: 28),
            ElevatedButton.icon(
              onPressed: () => _showCreateSheet(context, ref),
              icon: const Icon(Icons.add_rounded),
              label: const Text('Créer un objectif'),
              style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFF00C853)),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildList(BuildContext context, WidgetRef ref,
      List<Map<String, dynamic>> goals, MbongoThemePalette palette) {
    final active = goals.where((g) => g['status'] == 'ACTIVE').toList();
    final completed = goals.where((g) => g['status'] == 'COMPLETED').toList();
    final cancelled = goals.where((g) => g['status'] == 'CANCELLED').toList();

    final balances = <String, double>{};
    for (final goal in goals.where((g) => g['status'] != 'CANCELLED')) {
      final currency = goal['currency']?.toString() ?? 'CDF';
      balances[currency] = (balances[currency] ?? 0) +
          ((goal['savedAmount'] as num?)?.toDouble() ?? 0);
    }
    return RefreshIndicator(
        onRefresh: () => ref.refresh(_goalsProvider.future),
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.fromLTRB(20, 12, 20, 36),
          children: [
            CommunityHero(
                eyebrow: 'Mon épargne',
                title: 'Chaque pas compte.',
                subtitle:
                    '${active.length} objectif${active.length > 1 ? 's' : ''} en cours · ${completed.length} atteint${completed.length > 1 ? 's' : ''}',
                icon: Icons.savings_outlined,
                accent: savingsAccent,
                metrics: balances.entries
                    .map((entry) => CommunityMetric(
                        label: 'Mis de côté en ${entry.key}',
                        value: Money.format(entry.value, entry.key)))
                    .toList()),
            const SizedBox(height: 28),
            if (active.isNotEmpty) ...[
              _sectionLabel('En cours', Icons.trending_up_rounded,
                  const Color(0xFF00C853)),
              const SizedBox(height: 10),
              ...active.map((g) => _GoalCard(
                  goal: g, onAction: () => ref.invalidate(_goalsProvider))),
              const SizedBox(height: 20),
            ],
            if (completed.isNotEmpty) ...[
              _sectionLabel(
                  'Atteints', Icons.check_circle_rounded, AppColors.gold),
              const SizedBox(height: 10),
              ...completed.map((g) => _GoalCard(
                  goal: g, onAction: () => ref.invalidate(_goalsProvider))),
              const SizedBox(height: 20),
            ],
            if (cancelled.isNotEmpty) ...[
              _sectionLabel('Annulés', Icons.cancel_rounded, AppColors.muted),
              const SizedBox(height: 10),
              ...cancelled.map((g) => _GoalCard(
                  goal: g, onAction: () => ref.invalidate(_goalsProvider))),
            ],
            const SizedBox(height: 32),
            SizedBox(
              width: double.infinity,
              child: ElevatedButton.icon(
                onPressed: () => _showCreateSheet(context, ref),
                icon: const Icon(Icons.add_rounded),
                label: const Text('Nouvel objectif'),
                style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF00C853)),
              ),
            ),
          ],
        ));
  }

  Widget _sectionLabel(String text, IconData icon, Color color) {
    return Row(children: [
      Icon(icon, color: color, size: 16),
      const SizedBox(width: 6),
      Text(text,
          style: TextStyle(
              color: color, fontSize: 15, fontWeight: FontWeight.w700)),
    ]);
  }

  void _showCreateSheet(BuildContext context, WidgetRef ref) {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) =>
          _CreateGoalSheet(onCreated: () => ref.invalidate(_goalsProvider)),
    );
  }
}

// ─── Goal Card ───────────────────────────────────────────────────────────────

class _GoalCard extends ConsumerStatefulWidget {
  final Map<String, dynamic> goal;
  final VoidCallback onAction;
  const _GoalCard({required this.goal, required this.onAction});

  @override
  ConsumerState<_GoalCard> createState() => _GoalCardState();
}

class _GoalCardState extends ConsumerState<_GoalCard> {
  bool _loading = false;
  String? _operationPayload;
  String? _operationKey;
  String _key(String action, double amount) {
    final payload = '$action|$amount';
    if (_operationPayload != payload) {
      _operationPayload = payload;
      _operationKey =
          'goal-${DateTime.now().microsecondsSinceEpoch}-${Random.secure().nextInt(1 << 32)}';
    }
    return _operationKey!;
  }

  Future<void> _deposit() async {
    if (_loading) return;
    final amount =
        await _amountDialog('Déposer dans l\'objectif', 'Montant à déposer');
    if (amount == null || !mounted || _loading) return;
    setState(() => _loading = true);
    try {
      await ref.read(dioClientProvider).post(
          '/savings-goals/${widget.goal['id']}/deposit',
          {'amount': amount, 'idempotencyKey': _key('deposit', amount)});
      ref.read(walletProvider.notifier).refresh();
      _operationPayload = null;
      widget.onAction();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Opération effectuée.')));
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.toString())));
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _withdraw() async {
    if (_loading) return;
    final max = (widget.goal['savedAmount'] as num?)?.toDouble() ?? 0;
    final amount = await _amountDialog('Retirer de l\'objectif',
        'Montant à retirer (max ${max.toStringAsFixed(2)} ${widget.goal['currency'] ?? 'CDF'})');
    if (amount == null || !mounted || _loading) return;
    setState(() => _loading = true);
    try {
      await ref.read(dioClientProvider).post(
          '/savings-goals/${widget.goal['id']}/withdraw',
          {'amount': amount, 'idempotencyKey': _key('withdraw', amount)});
      ref.read(walletProvider.notifier).refresh();
      _operationPayload = null;
      widget.onAction();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Opération effectuée.')));
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.toString())));
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _cancel() async {
    final saved = (widget.goal['savedAmount'] as num?)?.toDouble() ?? 0;
    final confirm = await showDialog<bool>(
      context: context,
      builder: (_) => AlertDialog(
        title: const Text('Annuler l\'objectif ?'),
        content: Text(saved > 0
            ? '${saved.toStringAsFixed(2)} ${widget.goal['currency'] ?? 'CDF'} seront remis dans votre wallet.'
            : 'Cet objectif sera supprimé.'),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(context, false),
              child: const Text('Non')),
          TextButton(
              onPressed: () => Navigator.pop(context, true),
              child: const Text('Oui, annuler')),
        ],
      ),
    );
    if (confirm != true || !mounted) return;
    setState(() => _loading = true);
    try {
      await ref
          .read(dioClientProvider)
          .delete('/savings-goals/${widget.goal['id']}');
      ref.read(walletProvider.notifier).refresh();
      _operationPayload = null;
      widget.onAction();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Opération effectuée.')));
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.toString())));
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<double?> _amountDialog(String title, String label) async {
    final ctrl = TextEditingController();
    final formKey = GlobalKey<FormState>();
    final result = await showDialog<double>(
      context: context,
      builder: (_) => AlertDialog(
        title: Text(title),
        content: Form(
            key: formKey,
            child: TextFormField(
              controller: ctrl,
              keyboardType:
                  const TextInputType.numberWithOptions(decimal: true),
              autofocus: true,
              decoration: InputDecoration(
                  labelText: label,
                  suffixText: widget.goal['currency']?.toString()),
              validator: (value) {
                final amount = Money.parse(value ?? '');
                if (amount == null) {
                  return 'Montant positif, avec 2 décimales maximum';
                }
                if (title.startsWith('Retirer') &&
                    amount > (widget.goal['savedAmount'] as num)) {
                  return 'Solde épargne insuffisant';
                }
                return null;
              },
            )),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('Annuler')),
          TextButton(
            onPressed: () {
              if (formKey.currentState!.validate()) {
                Navigator.pop(context, Money.parse(ctrl.text)!);
              }
            },
            child: const Text('OK'),
          ),
        ],
      ),
    );
    ctrl.dispose();
    return result;
  }

  @override
  Widget build(BuildContext context) {
    final palette = MbongoThemeController.current;
    final g = widget.goal;
    final name = g['name']?.toString() ?? '';
    final emoji = g['emoji']?.toString() ?? '💰';
    final saved = (g['savedAmount'] as num?)?.toDouble() ?? 0;
    final target = (g['targetAmount'] as num?)?.toDouble() ?? 1;
    final currency = g['currency']?.toString() ?? 'CDF';
    final status = g['status']?.toString() ?? 'ACTIVE';
    final progress = (saved / target).clamp(0.0, 1.0);

    final isActive = status == 'ACTIVE';
    final isCompleted = status == 'COMPLETED';
    final deadlineStr = g['deadline'] != null
        ? DateFormat('dd/MM/yyyy')
            .format(DateTime.parse(g['deadline'].toString()))
        : null;

    return Container(
      margin: const EdgeInsets.only(bottom: 14),
      padding: const EdgeInsets.all(22),
      decoration: BoxDecoration(
        color: palette.panel,
        borderRadius: BorderRadius.circular(24),
        border: Border.all(
          color: isCompleted
              ? AppColors.gold.withValues(alpha: 0.4)
              : isActive
                  ? savingsAccent.withValues(alpha: 0.18)
                  : AppColors.border.withValues(alpha: 0.2),
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(children: [
            Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                    color: savingsAccent.withValues(alpha: .1),
                    borderRadius: BorderRadius.circular(16)),
                child: Text(emoji, style: const TextStyle(fontSize: 24))),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(name,
                        style: TextStyle(
                            color: communityText(),
                            fontSize: 17,
                            fontWeight: FontWeight.w700)),
                    if (deadlineStr != null)
                      Text('Objectif : $deadlineStr',
                          style: TextStyle(
                              color: communityMuted(), fontSize: 11.5)),
                  ]),
            ),
            CommunityProgress(
                value: progress,
                color: isCompleted ? likelembaAccent : savingsAccent),
          ]),
          const SizedBox(height: 14),
          Text(Money.format(saved, currency),
              style: TextStyle(
                  color: communityText(),
                  fontSize: 27,
                  letterSpacing: -.6,
                  fontWeight: FontWeight.w700)),
          const SizedBox(height: 4),
          Text('sur ${Money.format(target, currency)}',
              style: TextStyle(color: communityMuted(), fontSize: 12)),
          const SizedBox(height: 18),
          // Progress bar
          ClipRRect(
            borderRadius: BorderRadius.circular(8),
            child: LinearProgressIndicator(
              value: progress,
              minHeight: 8,
              backgroundColor: AppColors.border.withValues(alpha: 0.3),
              valueColor: AlwaysStoppedAnimation(
                  isCompleted ? likelembaAccent : savingsAccent),
            ),
          ),
          const SizedBox(height: 8),
          Text(
              isCompleted
                  ? 'Objectif atteint. Votre épargne reste disponible.'
                  : 'Encore ${Money.format((target - saved).clamp(0, target), currency)} pour votre projet.',
              style: TextStyle(
                  color: communityMuted(), fontSize: 12, height: 1.5)),
          if (isActive || isCompleted) ...[
            const SizedBox(height: 14),
            if (_loading)
              const Center(
                  child: SizedBox(
                      width: 22,
                      height: 22,
                      child: CircularProgressIndicator(strokeWidth: 2.4)))
            else
              Row(children: [
                Expanded(
                  child: FilledButton.icon(
                    onPressed: isActive ? _deposit : null,
                    icon: const Icon(Icons.add_rounded, size: 16),
                    label: const FittedBox(fit: BoxFit.scaleDown, child: Text('Épargner')),
                    style: FilledButton.styleFrom(
                      backgroundColor: savingsAccent,
                      foregroundColor: const Color(0xFF102C30),
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 14),
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: saved > 0 ? _withdraw : null,
                    icon: const Icon(Icons.remove_rounded, size: 16),
                    label: const FittedBox(fit: BoxFit.scaleDown, child: Text('Retirer')),
                    style: OutlinedButton.styleFrom(
                        foregroundColor: communityText(),
                        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 14),
                        side: BorderSide(color: communityMuted().withValues(alpha: .3))),
                  ),
                ),
                const SizedBox(width: 8),
                IconButton(
                  icon: const Icon(Icons.delete_outline_rounded,
                      color: AppColors.muted, size: 20),
                  onPressed: _cancel,
                  tooltip: 'Annuler',
                ),
              ]),
          ],
        ],
      ),
    );
  }
}

// ─── Create Sheet ───────────────────────────────────────────────────���────────

class _CreateGoalSheet extends ConsumerStatefulWidget {
  final VoidCallback onCreated;
  const _CreateGoalSheet({required this.onCreated});

  @override
  ConsumerState<_CreateGoalSheet> createState() => _CreateGoalSheetState();
}

class _CreateGoalSheetState extends ConsumerState<_CreateGoalSheet> {
  final _nameCtrl = TextEditingController();
  final _amountCtrl = TextEditingController();
  String _emoji = '💰';
  String _currency = 'CDF';
  DateTime? _deadline;
  bool _loading = false;

  static const _emojis = [
    '💰',
    '🏠',
    '🚗',
    '✈️',
    '📱',
    '🎓',
    '💍',
    '🏋️',
    '🎮',
    '👶'
  ];

  @override
  void dispose() {
    _nameCtrl.dispose();
    _amountCtrl.dispose();
    super.dispose();
  }

  Future<void> _create() async {
    final name = _nameCtrl.text.trim();
    final amount = Money.parse(_amountCtrl.text);
    if (name.isEmpty) {
      _snack('Entrez un nom');
      return;
    }
    if (_loading) return;
    final minimum = _currency == 'USD' ? 0.01 : 500;
    if (amount == null || amount < minimum) {
      _snack('Montant minimum : $minimum $_currency');
      return;
    }

    setState(() => _loading = true);
    try {
      await ref.read(dioClientProvider).post('/savings-goals', {
        'name': name,
        'targetAmount': amount,
        'currency': _currency,
        'emoji': _emoji,
        if (_deadline != null) 'deadline': _deadline!.toIso8601String(),
      });
      widget.onCreated();
      if (mounted) Navigator.of(context).pop();
    } catch (e) {
      _snack(e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _snack(String msg) =>
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));

  @override
  Widget build(BuildContext context) {
    final palette = MbongoThemeController.current;
    final bottom = MediaQuery.of(context).viewInsets.bottom;

    return Container(
      margin: EdgeInsets.only(left: 12, right: 12, bottom: bottom > 0 ? 0 : 8),
      padding: EdgeInsets.fromLTRB(20, 20, 20, bottom > 0 ? bottom + 20 : 24),
      decoration: BoxDecoration(
        color: palette.panel,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(28)),
        border: Border.all(color: AppColors.border.withValues(alpha: 0.25)),
      ),
      child: SafeArea(
        child: SingleChildScrollView(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: [
              Center(
                  child: Container(
                      width: 40,
                      height: 4,
                      decoration: BoxDecoration(
                          color: AppColors.border,
                          borderRadius: BorderRadius.circular(2)))),
              const SizedBox(height: 16),
              const Text('Nouvel objectif',
                  style: TextStyle(
                      color: AppColors.text,
                      fontSize: 18,
                      fontWeight: FontWeight.w900)),
              const SizedBox(height: 18),
              // Emoji picker
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: _emojis
                    .map((e) => GestureDetector(
                          onTap: () => setState(() => _emoji = e),
                          child: Container(
                            width: 42,
                            height: 42,
                            alignment: Alignment.center,
                            decoration: BoxDecoration(
                              color: _emoji == e
                                  ? const Color(0xFF00C853)
                                      .withValues(alpha: 0.15)
                                  : palette.panelAlt,
                              borderRadius: BorderRadius.circular(10),
                              border: Border.all(
                                  color: _emoji == e
                                      ? const Color(0xFF00C853)
                                      : AppColors.border
                                          .withValues(alpha: 0.3)),
                            ),
                            child:
                                Text(e, style: const TextStyle(fontSize: 22)),
                          ),
                        ))
                    .toList(),
              ),
              const SizedBox(height: 16),
              TextField(
                  controller: _nameCtrl,
                  decoration: const InputDecoration(
                      labelText: 'Nom de l\'objectif',
                      prefixIcon: Icon(Icons.label_rounded))),
              const SizedBox(height: 12),
              Row(children: [
                Expanded(
                  child: TextField(
                    controller: _amountCtrl,
                    keyboardType: TextInputType.number,
                    decoration: const InputDecoration(
                        labelText: 'Montant cible',
                        prefixIcon: Icon(Icons.payments_rounded)),
                  ),
                ),
                const SizedBox(width: 10),
                DropdownButton<String>(
                  value: _currency,
                  onChanged: (v) => setState(() => _currency = v!),
                  items: const [
                    DropdownMenuItem(value: 'CDF', child: Text('CDF')),
                    DropdownMenuItem(value: 'USD', child: Text('USD')),
                  ],
                ),
              ]),
              const SizedBox(height: 12),
              InkWell(
                borderRadius: BorderRadius.circular(12),
                onTap: () async {
                  final d = await showDatePicker(
                    context: context,
                    initialDate: DateTime.now().add(const Duration(days: 30)),
                    firstDate: DateTime.now(),
                    lastDate: DateTime.now().add(const Duration(days: 3650)),
                  );
                  if (d != null) setState(() => _deadline = d);
                },
                child: Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    border: Border.all(
                        color: AppColors.border.withValues(alpha: 0.4)),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Row(children: [
                    const Icon(Icons.calendar_today_rounded,
                        size: 18, color: AppColors.textSoft),
                    const SizedBox(width: 10),
                    Text(
                      _deadline != null
                          ? 'Objectif : ${DateFormat('dd/MM/yyyy').format(_deadline!)}'
                          : 'Date limite (optionnel)',
                      style: const TextStyle(
                          color: AppColors.textSoft, fontSize: 14),
                    ),
                  ]),
                ),
              ),
              const SizedBox(height: 20),
              SizedBox(
                height: 52,
                child: ElevatedButton.icon(
                  onPressed: _loading ? null : _create,
                  icon: _loading
                      ? const SizedBox(
                          width: 18,
                          height: 18,
                          child: CircularProgressIndicator(
                              strokeWidth: 2.4, color: Colors.white))
                      : const Icon(Icons.savings_rounded),
                  label: Text(_loading ? 'Création...' : 'Créer l\'objectif'),
                  style: ElevatedButton.styleFrom(
                      backgroundColor: const Color(0xFF00C853)),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
