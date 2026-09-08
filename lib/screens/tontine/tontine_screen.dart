import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../core/api/dio_client.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/mbongo_theme.dart';
import '../../widgets/common/mbongo_sub_app_bar.dart';

final _tontinesProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>((ref) async {
  final client = ref.read(dioClientProvider);
  final resp = await client.get('/tontines');
  final list = resp['data'] as List? ?? [];
  return list.cast<Map<String, dynamic>>();
});

class TontineScreen extends ConsumerWidget {
  const TontineScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final palette = MbongoThemeController.current;
    final dataAsync = ref.watch(_tontinesProvider);

    return Scaffold(
      backgroundColor: palette.shellBottom,
      appBar: MbongoSubAppBar(title: 'Tontine numérique'),
      floatingActionButton: FloatingActionButton.extended(
        backgroundColor: const Color(0xFFF59E0B),
        onPressed: () => _showCreateOrJoin(context, ref),
        icon: const Icon(Icons.add_rounded, color: Colors.black87),
        label: const Text('Créer / Rejoindre', style: TextStyle(color: Colors.black87, fontWeight: FontWeight.w800)),
      ),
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
          error: (_, __) => Center(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(Icons.wifi_off_rounded, color: AppColors.textSoft, size: 48),
                const SizedBox(height: 12),
                const Text('Erreur de chargement', style: TextStyle(color: AppColors.textSoft, fontWeight: FontWeight.w700)),
                const SizedBox(height: 12),
                ElevatedButton(onPressed: () => ref.refresh(_tontinesProvider), child: const Text('Réessayer')),
              ],
            ),
          ),
          data: (tontines) => tontines.isEmpty ? _buildEmpty(context, ref) : _buildList(context, ref, tontines, palette),
        ),
      ),
    );
  }

  Widget _buildEmpty(BuildContext context, WidgetRef ref) => Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              padding: const EdgeInsets.all(24),
              decoration: BoxDecoration(color: const Color(0xFFF59E0B).withValues(alpha: 0.1), shape: BoxShape.circle),
              child: const Text('🤝', style: TextStyle(fontSize: 48)),
            ),
            const SizedBox(height: 20),
            const Text('Aucune tontine', style: TextStyle(color: AppColors.text, fontSize: 18, fontWeight: FontWeight.w900)),
            const SizedBox(height: 8),
            const Text('Créez un groupe d\'épargne rotatif\nou rejoignez-en un avec un code.', style: TextStyle(color: AppColors.textSoft, fontSize: 13, height: 1.5), textAlign: TextAlign.center),
            const SizedBox(height: 24),
            ElevatedButton.icon(
              style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFFF59E0B), foregroundColor: Colors.black87, padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 14)),
              onPressed: () => _showCreateOrJoin(context, ref),
              icon: const Icon(Icons.add_rounded),
              label: const Text('Commencer', style: TextStyle(fontWeight: FontWeight.w800)),
            ),
          ],
        ),
      );

  Widget _buildList(BuildContext context, WidgetRef ref, List<Map<String, dynamic>> tontines, MbongoThemePalette palette) {
    return RefreshIndicator(
      color: const Color(0xFFF59E0B),
      onRefresh: () => ref.refresh(_tontinesProvider.future),
      child: ListView.separated(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 100),
        itemCount: tontines.length,
        separatorBuilder: (_, __) => const SizedBox(height: 12),
        itemBuilder: (_, i) => _TontineCard(tontine: tontines[i], onTap: () => _openDetail(context, ref, tontines[i])),
      ),
    );
  }

  void _openDetail(BuildContext context, WidgetRef ref, Map<String, dynamic> tontine) {
    Navigator.push(context, MaterialPageRoute(builder: (_) => TontineDetailScreen(tontineId: tontine['id'].toString()))).then((_) => ref.refresh(_tontinesProvider));
  }

  void _showCreateOrJoin(BuildContext context, WidgetRef ref) {
    showModalBottomSheet(
      context: context,
      backgroundColor: Colors.transparent,
      builder: (_) => _CreateOrJoinSheet(onDone: () => ref.refresh(_tontinesProvider)),
    );
  }
}

class _TontineCard extends StatelessWidget {
  final Map<String, dynamic> tontine;
  final VoidCallback onTap;
  const _TontineCard({required this.tontine, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final palette = MbongoThemeController.current;
    final fmt = NumberFormat('#,##0', 'fr_FR');
    final status = tontine['status']?.toString() ?? 'PENDING';
    final name = tontine['name']?.toString() ?? '';
    final emoji = tontine['emoji']?.toString() ?? '🤝';
    final amount = (tontine['amount'] as num?)?.toDouble() ?? 0;
    final currency = tontine['currency']?.toString() ?? 'CDF';
    final memberCount = (tontine['memberCount'] as num?)?.toInt() ?? 0;
    final maxMembers = (tontine['maxMembers'] as num?)?.toInt() ?? 0;
    final isCreator = tontine['isCreator'] == true;
    final inviteCode = tontine['inviteCode']?.toString() ?? '';

    final statusColor = status == 'ACTIVE' ? AppColors.green : status == 'COMPLETED' ? AppColors.cyan : status == 'CANCELLED' ? AppColors.red : const Color(0xFFF59E0B);
    final statusLabel = status == 'ACTIVE' ? 'En cours' : status == 'COMPLETED' ? 'Terminée' : status == 'CANCELLED' ? 'Annulée' : 'En attente';

    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(18),
      child: Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: palette.panelAlt,
          borderRadius: BorderRadius.circular(18),
          border: Border.all(color: statusColor.withValues(alpha: 0.25)),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Text(emoji, style: const TextStyle(fontSize: 28)),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(name, style: const TextStyle(color: AppColors.text, fontSize: 16, fontWeight: FontWeight.w900)),
                      const SizedBox(height: 2),
                      Text('${fmt.format(amount)} $currency · $memberCount/$maxMembers membres', style: const TextStyle(color: AppColors.textSoft, fontSize: 12)),
                    ],
                  ),
                ),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(color: statusColor.withValues(alpha: 0.15), borderRadius: BorderRadius.circular(20)),
                  child: Text(statusLabel, style: TextStyle(color: statusColor, fontSize: 11, fontWeight: FontWeight.w800)),
                ),
              ],
            ),
            if (isCreator && status == 'PENDING') ...[
              const SizedBox(height: 12),
              Row(
                children: [
                  const Icon(Icons.share_rounded, color: AppColors.textSoft, size: 14),
                  const SizedBox(width: 6),
                  Text('Code invitation : ', style: const TextStyle(color: AppColors.textSoft, fontSize: 12)),
                  GestureDetector(
                    onTap: () {
                      Clipboard.setData(ClipboardData(text: inviteCode));
                      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Code copié : $inviteCode'), backgroundColor: AppColors.green, behavior: SnackBarBehavior.floating));
                    },
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                      decoration: BoxDecoration(color: const Color(0xFFF59E0B).withValues(alpha: 0.15), borderRadius: BorderRadius.circular(6)),
                      child: Text(inviteCode, style: const TextStyle(color: Color(0xFFF59E0B), fontWeight: FontWeight.w900, fontSize: 13, letterSpacing: 2)),
                    ),
                  ),
                  const SizedBox(width: 4),
                  const Icon(Icons.copy_rounded, color: Color(0xFFF59E0B), size: 14),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _CreateOrJoinSheet extends StatefulWidget {
  final VoidCallback onDone;
  const _CreateOrJoinSheet({required this.onDone});

  @override
  State<_CreateOrJoinSheet> createState() => _CreateOrJoinSheetState();
}

class _CreateOrJoinSheetState extends State<_CreateOrJoinSheet> with SingleTickerProviderStateMixin {
  late final TabController _tab;
  final _formKey = GlobalKey<FormState>();
  final _nameCtrl = TextEditingController();
  final _amountCtrl = TextEditingController();
  final _membersCtrl = TextEditingController(text: '5');
  final _joinCodeCtrl = TextEditingController();
  String _currency = 'CDF';
  String _frequency = 'MONTHLY';
  String _emoji = '🤝';
  bool _loading = false;

  final _emojis = ['🤝', '💰', '🏆', '🌟', '💎', '🎯', '🚀', '🌙', '🔥', '💪'];

  @override
  void initState() {
    super.initState();
    _tab = TabController(length: 2, vsync: this);
  }

  @override
  void dispose() {
    _tab.dispose();
    _nameCtrl.dispose();
    _amountCtrl.dispose();
    _membersCtrl.dispose();
    _joinCodeCtrl.dispose();
    super.dispose();
  }

  Future<void> _create() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() => _loading = true);
    try {
      final client = ProviderScope.containerOf(context).read(dioClientProvider);
      await client.post('/tontines', {
        'name': _nameCtrl.text.trim(),
        'amount': double.parse(_amountCtrl.text.trim()),
        'maxMembers': int.parse(_membersCtrl.text.trim()),
        'currency': _currency,
        'frequency': _frequency,
        'emoji': _emoji,
      });
      widget.onDone();
      if (mounted) Navigator.pop(context);
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString()), backgroundColor: AppColors.red, behavior: SnackBarBehavior.floating));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _join() async {
    final code = _joinCodeCtrl.text.trim().toUpperCase();
    if (code.length < 4) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Code invalide'), backgroundColor: AppColors.red, behavior: SnackBarBehavior.floating));
      return;
    }
    setState(() => _loading = true);
    try {
      final client = ProviderScope.containerOf(context).read(dioClientProvider);
      await client.post('/tontines/join', {'inviteCode': code});
      widget.onDone();
      if (mounted) Navigator.pop(context);
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString()), backgroundColor: AppColors.red, behavior: SnackBarBehavior.floating));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final palette = MbongoThemeController.current;

    return Container(
      margin: const EdgeInsets.all(12),
      decoration: BoxDecoration(color: palette.panel, borderRadius: BorderRadius.circular(24)),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            margin: const EdgeInsets.only(top: 10),
            width: 36, height: 4,
            decoration: BoxDecoration(color: AppColors.textSoft.withValues(alpha: 0.4), borderRadius: BorderRadius.circular(2)),
          ),
          const SizedBox(height: 16),
          TabBar(
            controller: _tab,
            indicatorColor: const Color(0xFFF59E0B),
            labelColor: const Color(0xFFF59E0B),
            unselectedLabelColor: AppColors.textSoft,
            labelStyle: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14),
            tabs: const [Tab(text: 'Créer'), Tab(text: 'Rejoindre')],
          ),
          SizedBox(
            height: 400,
            child: TabBarView(
              controller: _tab,
              children: [
                SingleChildScrollView(
                  padding: const EdgeInsets.all(20),
                  child: Form(
                    key: _formKey,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Wrap(
                          spacing: 8,
                          children: _emojis.map((e) => GestureDetector(
                            onTap: () => setState(() => _emoji = e),
                            child: Container(
                              padding: const EdgeInsets.all(8),
                              decoration: BoxDecoration(
                                color: _emoji == e ? const Color(0xFFF59E0B).withValues(alpha: 0.2) : Colors.transparent,
                                borderRadius: BorderRadius.circular(10),
                                border: Border.all(color: _emoji == e ? const Color(0xFFF59E0B) : Colors.transparent),
                              ),
                              child: Text(e, style: const TextStyle(fontSize: 22)),
                            ),
                          )).toList(),
                        ),
                        const SizedBox(height: 14),
                        TextFormField(
                          controller: _nameCtrl,
                          style: const TextStyle(color: AppColors.text),
                          decoration: _inputDeco('Nom de la tontine', Icons.group_rounded),
                          validator: (v) => v == null || v.trim().isEmpty ? 'Requis' : null,
                        ),
                        const SizedBox(height: 10),
                        Row(children: [
                          Expanded(child: TextFormField(
                            controller: _amountCtrl,
                            keyboardType: TextInputType.number,
                            style: const TextStyle(color: AppColors.text),
                            decoration: _inputDeco('Cotisation', Icons.attach_money_rounded),
                            validator: (v) {
                              final n = double.tryParse(v ?? '');
                              return n == null || n < 500 ? 'Min 500' : null;
                            },
                          )),
                          const SizedBox(width: 8),
                          DropdownButton<String>(
                            value: _currency,
                            dropdownColor: MbongoThemeController.current.panel,
                            style: const TextStyle(color: AppColors.text, fontWeight: FontWeight.w700),
                            underline: const SizedBox(),
                            items: const [
                              DropdownMenuItem(value: 'CDF', child: Text('CDF')),
                              DropdownMenuItem(value: 'USD', child: Text('USD')),
                            ],
                            onChanged: (v) => setState(() => _currency = v!),
                          ),
                        ]),
                        const SizedBox(height: 10),
                        Row(children: [
                          Expanded(child: TextFormField(
                            controller: _membersCtrl,
                            keyboardType: TextInputType.number,
                            style: const TextStyle(color: AppColors.text),
                            decoration: _inputDeco('Nb membres (2-20)', Icons.people_rounded),
                            validator: (v) {
                              final n = int.tryParse(v ?? '');
                              return n == null || n < 2 || n > 20 ? '2-20' : null;
                            },
                          )),
                          const SizedBox(width: 8),
                          DropdownButton<String>(
                            value: _frequency,
                            dropdownColor: MbongoThemeController.current.panel,
                            style: const TextStyle(color: AppColors.text, fontWeight: FontWeight.w700),
                            underline: const SizedBox(),
                            items: const [
                              DropdownMenuItem(value: 'WEEKLY', child: Text('Hebdo')),
                              DropdownMenuItem(value: 'BIWEEKLY', child: Text('Bihebdo')),
                              DropdownMenuItem(value: 'MONTHLY', child: Text('Mensuel')),
                            ],
                            onChanged: (v) => setState(() => _frequency = v!),
                          ),
                        ]),
                        const SizedBox(height: 20),
                        SizedBox(
                          width: double.infinity,
                          child: ElevatedButton(
                            style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFFF59E0B), foregroundColor: Colors.black87, padding: const EdgeInsets.symmetric(vertical: 14)),
                            onPressed: _loading ? null : _create,
                            child: _loading ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.black54)) : const Text('Créer la tontine', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 15)),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.all(24),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text('Code d\'invitation', style: TextStyle(color: AppColors.textSoft, fontSize: 13, fontWeight: FontWeight.w700)),
                      const SizedBox(height: 8),
                      TextFormField(
                        controller: _joinCodeCtrl,
                        textCapitalization: TextCapitalization.characters,
                        style: const TextStyle(color: AppColors.text, fontSize: 22, fontWeight: FontWeight.w900, letterSpacing: 4),
                        decoration: _inputDeco('Ex: AB1C2D', Icons.vpn_key_rounded),
                        maxLength: 8,
                      ),
                      const SizedBox(height: 20),
                      const Text('Demandez le code à l\'administrateur de la tontine que vous souhaitez rejoindre.', style: TextStyle(color: AppColors.textSoft, fontSize: 12, height: 1.5)),
                      const Spacer(),
                      SizedBox(
                        width: double.infinity,
                        child: ElevatedButton(
                          style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFFF59E0B), foregroundColor: Colors.black87, padding: const EdgeInsets.symmetric(vertical: 14)),
                          onPressed: _loading ? null : _join,
                          child: _loading ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.black54)) : const Text('Rejoindre', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 15)),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  InputDecoration _inputDeco(String hint, IconData icon) => InputDecoration(
        hintText: hint,
        hintStyle: const TextStyle(color: AppColors.textSoft),
        prefixIcon: Icon(icon, color: AppColors.textSoft, size: 18),
        filled: true,
        fillColor: MbongoThemeController.current.panelAlt,
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide.none),
        contentPadding: const EdgeInsets.symmetric(vertical: 14, horizontal: 14),
      );
}

// ─── Detail screen ────────────────────────────────────────────────────────────

class TontineDetailScreen extends ConsumerWidget {
  final String tontineId;
  const TontineDetailScreen({super.key, required this.tontineId});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final palette = MbongoThemeController.current;
    final detailAsync = ref.watch(_detailProvider(tontineId));

    return Scaffold(
      backgroundColor: palette.shellBottom,
      appBar: MbongoSubAppBar(title: 'Détail tontine'),
      body: detailAsync.when(
        loading: () => const Center(child: CircularProgressIndicator(color: Color(0xFFF59E0B))),
        error: (e, _) => Center(child: Text(e.toString(), style: const TextStyle(color: AppColors.textSoft))),
        data: (t) => _buildDetail(context, ref, t, palette),
      ),
    );
  }

  Widget _buildDetail(BuildContext context, WidgetRef ref, Map<String, dynamic> t, MbongoThemePalette palette) {
    final fmt = NumberFormat('#,##0', 'fr_FR');
    final status = t['status']?.toString() ?? 'PENDING';
    final isCreator = t['isCreator'] == true;
    final rounds = (t['rounds'] as List?)?.cast<Map<String, dynamic>>() ?? [];
    final members = (t['members'] as List?)?.cast<Map<String, dynamic>>() ?? [];
    final amount = (t['amount'] as num?)?.toDouble() ?? 0;
    final currency = t['currency']?.toString() ?? 'CDF';

    final activeRound = rounds.where((r) => r['status'] == 'ACTIVE').firstOrNull;
    final myContrib = activeRound?['myContribution'];
    final alreadyPaid = myContrib != null;

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
      children: [
        // Header
        Container(
          padding: const EdgeInsets.all(18),
          decoration: BoxDecoration(
            gradient: const LinearGradient(colors: [Color(0xFF2A1A00), Color(0xFF3D2800)], begin: Alignment.topLeft, end: Alignment.bottomRight),
            borderRadius: BorderRadius.circular(20),
            border: Border.all(color: const Color(0xFFF59E0B).withValues(alpha: 0.3)),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(children: [
                Text(t['emoji']?.toString() ?? '🤝', style: const TextStyle(fontSize: 32)),
                const SizedBox(width: 12),
                Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(t['name']?.toString() ?? '', style: const TextStyle(color: AppColors.text, fontSize: 20, fontWeight: FontWeight.w900)),
                  Text('${fmt.format(amount)} $currency / tour · ${t['frequency']}', style: const TextStyle(color: AppColors.textSoft, fontSize: 12)),
                ])),
                if (isCreator && status == 'PENDING')
                  GestureDetector(
                    onTap: () {
                      Clipboard.setData(ClipboardData(text: t['inviteCode']?.toString() ?? ''));
                      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Code copié !'), backgroundColor: AppColors.green, behavior: SnackBarBehavior.floating));
                    },
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                      decoration: BoxDecoration(color: const Color(0xFFF59E0B).withValues(alpha: 0.15), borderRadius: BorderRadius.circular(10)),
                      child: Column(children: [
                        Text(t['inviteCode']?.toString() ?? '', style: const TextStyle(color: Color(0xFFF59E0B), fontWeight: FontWeight.w900, fontSize: 14, letterSpacing: 2)),
                        const Text('Copier', style: TextStyle(color: AppColors.textSoft, fontSize: 9)),
                      ]),
                    ),
                  ),
              ]),
              const SizedBox(height: 14),
              // Membres
              const Text('Membres', style: TextStyle(color: AppColors.textSoft, fontSize: 11, fontWeight: FontWeight.w700)),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: members.map((m) {
                  final isMe = m['isMe'] == true;
                  return Container(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                    decoration: BoxDecoration(
                      color: isMe ? const Color(0xFFF59E0B).withValues(alpha: 0.15) : AppColors.border.withValues(alpha: 0.15),
                      borderRadius: BorderRadius.circular(20),
                      border: Border.all(color: isMe ? const Color(0xFFF59E0B) : Colors.transparent),
                    ),
                    child: Text(
                      '${m['orderIndex'] + 1}. ${isMe ? "Moi" : m['name'] ?? m['phone'] ?? ''}',
                      style: TextStyle(color: isMe ? const Color(0xFFF59E0B) : AppColors.text, fontSize: 12, fontWeight: FontWeight.w700),
                    ),
                  );
                }).toList(),
              ),
            ],
          ),
        ),
        const SizedBox(height: 16),

        // Start button (creator, pending, ≥2 members)
        if (isCreator && status == 'PENDING' && members.length >= 2) ...[
          ElevatedButton.icon(
            style: ElevatedButton.styleFrom(backgroundColor: AppColors.green, foregroundColor: Colors.white, padding: const EdgeInsets.symmetric(vertical: 14)),
            onPressed: () => _doStart(context, ref),
            icon: const Icon(Icons.play_arrow_rounded),
            label: const Text('Démarrer la tontine', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 15)),
          ),
          const SizedBox(height: 12),
        ],

        // Contribute button
        if (status == 'ACTIVE' && activeRound != null && !alreadyPaid) ...[
          ElevatedButton.icon(
            style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFFF59E0B), foregroundColor: Colors.black87, padding: const EdgeInsets.symmetric(vertical: 14)),
            onPressed: () => _doContribute(context, ref),
            icon: const Icon(Icons.payments_rounded),
            label: Text('Cotiser ${fmt.format(amount)} $currency', style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 15)),
          ),
          const SizedBox(height: 12),
        ],

        if (status == 'ACTIVE' && alreadyPaid)
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: AppColors.green.withValues(alpha: 0.1), borderRadius: BorderRadius.circular(12)),
            child: const Row(children: [
              Icon(Icons.check_circle_rounded, color: AppColors.green, size: 18),
              SizedBox(width: 8),
              Text('Cotisation payée pour ce tour', style: TextStyle(color: AppColors.green, fontWeight: FontWeight.w700)),
            ]),
          ),

        const SizedBox(height: 16),

        // Rounds
        if (rounds.isNotEmpty) ...[
          const Text('Tours', style: TextStyle(color: AppColors.text, fontSize: 15, fontWeight: FontWeight.w900)),
          const SizedBox(height: 10),
          ...rounds.map((r) => _RoundTile(round: r, members: members, fmt: fmt, currency: currency)),
        ],

        // Cancel button
        if ((status == 'PENDING' || status == 'ACTIVE') && isCreator) ...[
          const SizedBox(height: 16),
          OutlinedButton.icon(
            style: OutlinedButton.styleFrom(foregroundColor: AppColors.red, side: const BorderSide(color: AppColors.red), padding: const EdgeInsets.symmetric(vertical: 12)),
            onPressed: () => _doCancel(context, ref),
            icon: const Icon(Icons.cancel_rounded, size: 16),
            label: const Text('Annuler la tontine', style: TextStyle(fontWeight: FontWeight.w700)),
          ),
        ],
      ],
    );
  }

  Future<void> _doStart(BuildContext context, WidgetRef ref) async {
    final client = ProviderScope.containerOf(context).read(dioClientProvider);
    try {
      await client.post('/tontines/$tontineId/start', {});
      ref.invalidate(_detailProvider(tontineId));
      if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Tontine démarrée !'), backgroundColor: AppColors.green, behavior: SnackBarBehavior.floating));
    } catch (e) {
      if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString()), backgroundColor: AppColors.red, behavior: SnackBarBehavior.floating));
    }
  }

  Future<void> _doContribute(BuildContext context, WidgetRef ref) async {
    final ok = await showDialog<bool>(context: context, builder: (_) => AlertDialog(
      backgroundColor: MbongoThemeController.current.panel,
      title: const Text('Confirmer la cotisation', style: TextStyle(color: AppColors.text, fontWeight: FontWeight.w900)),
      content: const Text('Votre cotisation sera débitée de votre portefeuille.', style: TextStyle(color: AppColors.textSoft)),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Annuler')),
        ElevatedButton(
          style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFFF59E0B), foregroundColor: Colors.black87),
          onPressed: () => Navigator.pop(context, true),
          child: const Text('Cotiser', style: TextStyle(fontWeight: FontWeight.w800)),
        ),
      ],
    ));
    if (ok != true || !context.mounted) return;
    final client = ProviderScope.containerOf(context).read(dioClientProvider);
    try {
      await client.post('/tontines/$tontineId/contribute', {});
      ref.invalidate(_detailProvider(tontineId));
      if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Cotisation effectuée !'), backgroundColor: AppColors.green, behavior: SnackBarBehavior.floating));
    } catch (e) {
      if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString()), backgroundColor: AppColors.red, behavior: SnackBarBehavior.floating));
    }
  }

  Future<void> _doCancel(BuildContext context, WidgetRef ref) async {
    final ok = await showDialog<bool>(context: context, builder: (_) => AlertDialog(
      backgroundColor: MbongoThemeController.current.panel,
      title: const Text('Annuler la tontine ?', style: TextStyle(color: AppColors.text, fontWeight: FontWeight.w900)),
      content: const Text('Cette action est irréversible.', style: TextStyle(color: AppColors.textSoft)),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Non')),
        ElevatedButton(style: ElevatedButton.styleFrom(backgroundColor: AppColors.red), onPressed: () => Navigator.pop(context, true), child: const Text('Annuler', style: TextStyle(color: Colors.white))),
      ],
    ));
    if (ok != true || !context.mounted) return;
    final client = ProviderScope.containerOf(context).read(dioClientProvider);
    try {
      await client.delete('/tontines/$tontineId');
      if (context.mounted) Navigator.pop(context);
    } catch (e) {
      if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString()), backgroundColor: AppColors.red, behavior: SnackBarBehavior.floating));
    }
  }
}

final _detailProvider = FutureProvider.autoDispose.family<Map<String, dynamic>, String>((ref, id) async {
  final client = ref.read(dioClientProvider);
  final resp = await client.get('/tontines/$id');
  return Map<String, dynamic>.from(resp as Map);
});

class _RoundTile extends StatelessWidget {
  final Map<String, dynamic> round;
  final List<Map<String, dynamic>> members;
  final NumberFormat fmt;
  final String currency;
  const _RoundTile({required this.round, required this.members, required this.fmt, required this.currency});

  @override
  Widget build(BuildContext context) {
    final palette = MbongoThemeController.current;
    final status = round['status']?.toString() ?? 'PENDING';
    final rn = (round['roundNumber'] as num?)?.toInt() ?? 0;
    final collected = (round['collectedAmount'] as num?)?.toDouble() ?? 0;
    final target = (round['targetAmount'] as num?)?.toDouble() ?? 1;
    final benefId = round['beneficiaryId']?.toString() ?? '';
    final contribs = (round['contributions'] as List?)?.cast<Map<String, dynamic>>() ?? [];
    final benef = members.where((m) => m['userId'] == benefId).firstOrNull;
    final progress = (collected / target).clamp(0.0, 1.0);

    final statusColor = status == 'ACTIVE' ? const Color(0xFFF59E0B) : status == 'COMPLETED' ? AppColors.green : AppColors.textSoft;

    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: palette.panelAlt,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: statusColor.withValues(alpha: 0.2)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(children: [
            Container(
              width: 30, height: 30,
              decoration: BoxDecoration(color: statusColor.withValues(alpha: 0.15), shape: BoxShape.circle),
              child: Center(child: Text('$rn', style: TextStyle(color: statusColor, fontWeight: FontWeight.w900, fontSize: 13))),
            ),
            const SizedBox(width: 10),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('Tour $rn — ${benef != null ? (benef['isMe'] == true ? "Moi" : benef['name'] ?? '') : ""}', style: const TextStyle(color: AppColors.text, fontWeight: FontWeight.w800, fontSize: 13)),
              Text('${fmt.format(collected)} / ${fmt.format(target)} $currency', style: const TextStyle(color: AppColors.textSoft, fontSize: 11)),
            ])),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
              decoration: BoxDecoration(color: statusColor.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(20)),
              child: Text(status == 'ACTIVE' ? 'En cours' : status == 'COMPLETED' ? 'Terminé' : 'À venir', style: TextStyle(color: statusColor, fontSize: 10, fontWeight: FontWeight.w800)),
            ),
          ]),
          if (status == 'ACTIVE') ...[
            const SizedBox(height: 10),
            ClipRRect(
              borderRadius: BorderRadius.circular(4),
              child: LinearProgressIndicator(value: progress, backgroundColor: AppColors.border.withValues(alpha: 0.3), color: const Color(0xFFF59E0B), minHeight: 5),
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 6,
              children: members.map((m) {
                final paid = contribs.any((c) => c['userId'] == m['userId']);
                return Container(
                  padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 3),
                  decoration: BoxDecoration(color: paid ? AppColors.green.withValues(alpha: 0.15) : AppColors.border.withValues(alpha: 0.15), borderRadius: BorderRadius.circular(6)),
                  child: Row(mainAxisSize: MainAxisSize.min, children: [
                    Icon(paid ? Icons.check_rounded : Icons.access_time_rounded, size: 10, color: paid ? AppColors.green : AppColors.textSoft),
                    const SizedBox(width: 4),
                    Text(m['isMe'] == true ? 'Moi' : m['name']?.toString().split(' ').first ?? '', style: TextStyle(color: paid ? AppColors.green : AppColors.textSoft, fontSize: 10, fontWeight: FontWeight.w700)),
                  ]),
                );
              }).toList(),
            ),
          ],
        ],
      ),
    );
  }
}
