import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../features/toll/data/toll_api.dart';
import '../../features/toll/presentation/toll_scanner.dart';
import '../../features/toll/presentation/toll_receipt.dart';

class TollScreen extends StatefulWidget {
  final TollApi? api;
  final VoidCallback? onSignedOut;
  const TollScreen({super.key, this.api, this.onSignedOut});
  @override
  State<TollScreen> createState() => _TollScreenState();
}

class _TollScreenState extends State<TollScreen> with WidgetsBindingObserver {
  late final api = widget.api ?? TollApi();
  final phone = TextEditingController(),
      password = TextEditingController(),
      newPassword = TextEditingController(),
      code = TextEditingController(),
      declared = TextEditingController();
  Map<String, dynamic>? me, ticket, attempt;
  List<Map<String, dynamic>> shifts = [], history = [];
  String siteId = '', method = 'CASH', message = '', pendingKey = '';
  bool busy = false, boot = true, cashReceived = false;
  int tab = 0;
  double paper = 80;
  Map<String, dynamic>? get activeShift {
    for (final s in shifts) {
      if (s['operatorId'] == me?['operator']['id'] && s['status'] != 'CLOSED') {
        return s;
      }
    }
    return null;
  }

  bool get agent =>
      (me?['capabilities']?['operationsEnabled'] ?? !api.isPlatform) == true &&
      List<dynamic>.from(me?['operator']['roles'] ?? []).contains('TOLL_AGENT');
  String get operatorId => me?['operator']['id'].toString() ?? '';
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _init();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && me != null && !busy) {
      run(refresh);
    }
  }

  Future<void> _init() async {
    if (api.configured) {
      try {
        await api.restore();
        await refresh();
      } catch (e) {
        if (e is TollApiFailure && e.status == 401 && mounted) {
          widget.onSignedOut?.call();
        }
        if (e is! TollApiFailure || e.status != 401) message = e.toString();
      }
    }
    if (mounted) setState(() => boot = false);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    for (final c in [phone, password, newPassword, code, declared]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> refresh() async {
    final u = await api.call('auth/me');
    if (!mounted) return;
    setState(() => me = u);
    if (u['operator']['mustChangePassword'] == true) return;
    final data = await Future.wait([api.call('shifts'), api.call('history')]);
    if (!mounted) return;
    setState(() {
      shifts = List<Map<String, dynamic>>.from((data[0]['data'] as List)
          .map((e) => Map<String, dynamic>.from(e as Map)));
      history = List<Map<String, dynamic>>.from((data[1]['data'] as List)
          .map((e) => Map<String, dynamic>.from(e as Map)));
      final a = u['operator']['assignments'] as List;
      if (siteId.isEmpty && a.isNotEmpty) siteId = a.first['siteId'].toString();
    });
    final key = await api.pending(operatorId);
    if (key != null && attempt == null) {
      pendingKey = key;
      try {
        final a = await api.call('attempts/by-key/${Uri.encodeComponent(key)}');
        if (mounted) {
          setState(() {
            attempt = a;
            tab = 1;
            pendingKey = '';
          });
        }
      } catch (_) {
        if (mounted) {
          setState(() => message =
              'Une demande interrompue reste à vérifier. Aucun nouvel encaissement ne sera lancé.');
        }
      }
    }
  }

  Future<void> run(Future<void> Function() work) async {
    if (busy) return;
    setState(() {
      busy = true;
      message = '';
    });
    try {
      await work();
    } catch (e) {
      if (mounted) {
        setState(() {
          message = e.toString();
          if (e is TollApiFailure && e.status == 401) me = null;
        });
        if (e is TollApiFailure && e.status == 401) {
          widget.onSignedOut?.call();
        }
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> lookup() async {
    if (activeShift == null) return;
    await run(() async {
      final t = await api.call('tickets/lookup',
          body: {'shiftId': activeShift!['id'], 'scan': code.text.trim()});
      if (mounted) {
        setState(() {
          ticket = t;
          attempt = null;
          method = (t['methods'] as List).first.toString();
          cashReceived = false;
          tab = 1;
        });
      }
    });
  }

  Future<void> scan() async {
    final result = await Navigator.push<String>(
        context, MaterialPageRoute(builder: (_) => const TollTicketScanner()));
    if (result != null && mounted) {
      code.text = result;
      await lookup();
    }
  }

  Future<void> pay() async {
    if (ticket == null || activeShift == null || pendingKey.isNotEmpty) return;
    await run(() async {
      final key = api.key();
      await api.savePending(operatorId, key);
      try {
        final a = await api.call('attempts', body: {
          'ticketId': ticket!['id'],
          'shiftId': activeShift!['id'],
          'digest': ticket!['digest'],
          'method': method,
          'idempotencyKey': key,
          if (method != 'DEMO_DIGITAL') 'cashReceived': cashReceived
        });
        if (mounted) {
          setState(() {
            attempt = a;
            ticket = null;
          });
        }
        await refresh();
      } catch (e) {
        if (e is TollApiFailure && e.status != null && e.status! < 500) {
          await api.clearPending(operatorId);
          rethrow;
        }
        pendingKey = key;
        try {
          final a =
              await api.call('attempts/by-key/${Uri.encodeComponent(key)}');
          if (mounted) {
            setState(() {
              attempt = a;
              ticket = null;
              pendingKey = '';
              message =
                  'Demande retrouvée. Consultez son statut ; aucun second encaissement créé.';
            });
          }
          return;
        } catch (_) {
          if (mounted) {
            setState(() => message =
                'Résultat incertain. Vérifiez la demande existante avant de poursuivre.');
          }
        }
        rethrow;
      }
    });
  }

  Future<void> poll() async {
    if (attempt == null) return;
    await run(() async {
      final a = await api.call('attempts/${attempt!['id']}');
      if (!['UNKNOWN', 'PROCESSING', 'CREATED'].contains(a['paymentStatus'])) {
        await api.clearPending(operatorId);
      }
      if (mounted) setState(() => attempt = a);
      await refresh();
    });
  }

  Future<void> printReceipt() async {
    if (attempt == null) return;
    await run(() async {
      final r = await api.call('attempts/${attempt!['id']}/print',
          body: {'outcome': 'UNKNOWN'});
      final a = Map<String, dynamic>.from(r['receipt'] as Map);
      if (mounted) setState(() => attempt = a);
      await printTollReceipt(a,
          widthMm: paper, duplicate: r['duplicate'] == true);
      if (mounted) {
        setState(() => message =
            'Dialogue PDF/impression ouvert. Le résultat sur imprimante physique n’est pas confirmé.');
      }
    });
  }

  Widget field(String label, TextEditingController ctrl,
          {bool obscure = false, TextInputType? keyboard}) =>
      Padding(
          padding: const EdgeInsets.only(bottom: 14),
          child: TextField(
              controller: ctrl,
              obscureText: obscure,
              keyboardType: keyboard,
              decoration: InputDecoration(
                  labelText: label, border: const OutlineInputBorder())));
  Widget button(String label, VoidCallback? action, {bool primary = false}) =>
      Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: SizedBox(
              width: double.infinity,
              child: primary
                  ? FilledButton(
                      onPressed: busy ? null : action,
                      child: Padding(
                          padding: const EdgeInsets.all(13),
                          child: Text(label)))
                  : OutlinedButton(
                      onPressed: busy ? null : action,
                      child: Padding(
                          padding: const EdgeInsets.all(13),
                          child: Text(label)))));
  Widget card(List<Widget> children) => Card(
      child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: children)));
  Widget title(String text) => Padding(
      padding: const EdgeInsets.only(bottom: 16),
      child: Text(text,
          style: const TextStyle(fontSize: 23, fontWeight: FontWeight.bold)));
  Widget detail(String label, dynamic value) => Padding(
      padding: const EdgeInsets.symmetric(vertical: 7),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Expanded(child: Text(label)),
        Expanded(
            child: Text(value.toString(),
                textAlign: TextAlign.right,
                style: const TextStyle(fontWeight: FontWeight.w700)))
      ]));
  @override
  Widget build(BuildContext context) {
    final assignments =
        List<dynamic>.from(me?['operator']['assignments'] ?? []);
    return Theme(
        data: ThemeData(
            colorScheme:
                ColorScheme.fromSeed(seedColor: const Color(0xff173f64)),
            useMaterial3: true,
            scaffoldBackgroundColor: const Color(0xfff2f5f8)),
        child: Scaffold(
            appBar: AppBar(title: const Text('MBONGO · Péage'), actions: [
              if (me != null)
                IconButton(
                    tooltip: 'Déconnexion Péage',
                    onPressed: () => run(() async {
                          await api.logout();
                          if (mounted && widget.onSignedOut != null) {
                            widget.onSignedOut!();
                            return;
                          }
                          if (mounted) {
                            setState(() {
                              me = null;
                              attempt = null;
                              ticket = null;
                              history = [];
                              shifts = [];
                              pendingKey = '';
                            });
                          }
                        }),
                    icon: const Icon(Icons.logout))
            ]),
            body: boot
                ? const Center(child: CircularProgressIndicator())
                : ListView(padding: const EdgeInsets.all(16), children: [
                    Container(
                        padding: const EdgeInsets.all(12),
                        color: const Color(0xffffefc8),
                        child: Text(
                            api.isPlatform
                                ? 'PÉAGE MBONGO · Accès limité à votre péage et aux postes autorisés'
                                : 'DÉMONSTRATION · Aucun fonds réel · Core Banking et POS non connectés',
                            style: const TextStyle(
                                color: Color(0xff674800),
                                fontWeight: FontWeight.w700))),
                    const SizedBox(height: 16),
                    if (!api.configured)
                      card([
                        title('Espace Péage indisponible'),
                        const Text(
                            'Cet espace n’est pas disponible dans cet environnement. Contactez l’administrateur.')
                      ])
                    else if (me == null && widget.onSignedOut != null)
                      card([
                        title('Connexion indisponible'),
                        const Text('Réessayez ou revenez à la connexion.'),
                        button('Réessayer', () => run(refresh)),
                        button('Retour à la connexion', widget.onSignedOut!),
                      ])
                    else if (me == null)
                      card([
                        title(api.isPlatform
                            ? 'Votre espace Péage'
                            : 'Votre poste d’encaissement'),
                        const Text(
                            'Accès réservé aux habilitations Péage, distinct du compte client.'),
                        const SizedBox(height: 20),
                        field('Téléphone', phone,
                            keyboard: TextInputType.phone),
                        field('Mot de passe', password, obscure: true),
                        button(
                            'Accéder au Péage',
                            () => run(() async {
                                  await api.login(
                                      phone.text.trim(), password.text);
                                  password.clear();
                                  await refresh();
                                }),
                            primary: true)
                      ])
                    else if (me!['operator']['mustChangePassword'] == true)
                      card([
                        title('Créer votre mot de passe'),
                        const Text(
                            'Le mot de passe temporaire doit être remplacé avant toute opération.'),
                        const SizedBox(height: 20),
                        field('Mot de passe temporaire', password,
                            obscure: true),
                        field('Nouveau mot de passe (8 caractères minimum)',
                            newPassword,
                            obscure: true),
                        button(
                            'Enregistrer et continuer',
                            () => run(() async {
                                  await api.changePassword(
                                      password.text, newPassword.text);
                                  password.clear();
                                  newPassword.clear();
                                  await refresh();
                                }),
                            primary: true)
                      ])
                    else ...[
                      Text(me!['company']['name'].toString(),
                          style: const TextStyle(
                              fontSize: 15, fontWeight: FontWeight.bold)),
                      if (api.isPlatform && me!['company']['address'] != null)
                        Text([me!['company']['address'], me!['company']['city']]
                            .where((x) => x != null)
                            .join(', ')),
                      if (api.isPlatform)
                        const Padding(
                            padding: EdgeInsets.symmetric(vertical: 8),
                            child: Text(
                                'Consultez les recettes de votre péage. Les encaissements nécessitent la connexion des tickets et des services CADECO.')),
                      const SizedBox(height: 12),
                      SegmentedButton<int>(
                          segments: [
                            const ButtonSegment(
                                value: 0, label: Text('Accueil')),
                            ButtonSegment(
                                value: 1,
                                label: const Text('Ticket'),
                                enabled: !api.isPlatform),
                            const ButtonSegment(
                                value: 2, label: Text('Historique'))
                          ],
                          selected: {
                            tab
                          },
                          onSelectionChanged: (v) =>
                              setState(() => tab = v.first)),
                      const SizedBox(height: 16),
                      if (pendingKey.isNotEmpty)
                        card([
                          title('Demande interrompue à vérifier'),
                          const Text(
                              'Les nouveaux encaissements restent bloqués tant que le résultat est incertain.'),
                          button(
                              'Retrouver la demande existante',
                              () => run(() async {
                                    final a = await api.call(
                                        'attempts/by-key/${Uri.encodeComponent(pendingKey)}');
                                    if (mounted) {
                                      setState(() {
                                        attempt = a;
                                        ticket = null;
                                        pendingKey = '';
                                        tab = 1;
                                      });
                                    }
                                  }))
                        ]),
                      if (tab == 0)
                        card([
                          title('Bonjour, ${me!['operator']['name']}'),
                          if (activeShift != null) ...[
                            detail('Site', activeShift!['site']['name']),
                            detail('Service', activeShift!['status']),
                            if (agent && activeShift!['status'] == 'OPEN')
                              button('Scanner un ticket', scan, primary: true),
                            if (agent && activeShift!['status'] == 'OPEN') ...[
                              field(
                                  'Espèces réellement comptées (${me!['company']['currency']})',
                                  declared,
                                  keyboard:
                                      const TextInputType.numberWithOptions(
                                          decimal: true)),
                              button(
                                  'Soumettre la caisse au superviseur',
                                  () => run(() async {
                                        await api.call(
                                            'shifts/${activeShift!['id']}/submit',
                                            body: {
                                              'declaredCash':
                                                  declared.text.trim()
                                            });
                                        await refresh();
                                      }))
                            ]
                          ] else if (agent) ...[
                            DropdownButtonFormField<String>(
                                initialValue: siteId.isEmpty ? null : siteId,
                                decoration: const InputDecoration(
                                    labelText: 'Site autorisé',
                                    border: OutlineInputBorder()),
                                items: assignments
                                    .map((a) => DropdownMenuItem(
                                        value: a['siteId'].toString(),
                                        child:
                                            Text(a['site']['name'].toString())))
                                    .toList(),
                                onChanged: (v) =>
                                    setState(() => siteId = v ?? '')),
                            const SizedBox(height: 16),
                            const Text(
                                'Le fond de caisse initial de cette démonstration est déclaré à 0,00.'),
                            button(
                                'Ouvrir le service',
                                () => run(() async {
                                      await api.call('shifts', body: {
                                        'siteId': siteId,
                                        'openingAmount': '0.00'
                                      });
                                      await refresh();
                                    }),
                                primary: true)
                          ] else
                            const Text(
                                'Votre habilitation donne accès au suivi de votre périmètre. La supervision complète est disponible dans l’espace Péage web dédié.'),
                          const Text(
                              'L’encaissement, le règlement bancaire et le passage sont trois états distincts.')
                        ]),
                      if (tab == 1) ...[
                        if (attempt != null)
                          card([
                            title('Ticket ${attempt!['ticket']}'),
                            Text(
                                tollMoney(attempt!['total'],
                                    attempt!['currency'].toString()),
                                style: const TextStyle(
                                    fontSize: 32, fontWeight: FontWeight.bold)),
                            detail('Paiement', attempt!['paymentStatus']),
                            detail('Règlement bancaire · démo',
                                attempt!['settlementStatus']),
                            detail('Passage', attempt!['passageStatus']),
                            if (attempt!['demoPayerUrl'] != null)
                              button(
                                  'Ouvrir l’autorisation fictive du payeur',
                                  () => run(() async {
                                        final u = Uri.parse(
                                            attempt!['demoPayerUrl']
                                                .toString());
                                        if (!TollApi.allowedEndpoint(
                                            u.origin)) {
                                          throw const TollApiFailure(
                                              'Lien de démonstration non autorisé');
                                        }
                                        await launchUrl(u,
                                            mode:
                                                LaunchMode.externalApplication);
                                      })),
                            button('Vérifier le statut', poll),
                            if (attempt!['receiptUrl'] != null) ...[
                              DropdownButton<double>(
                                  value: paper,
                                  items: const [
                                    DropdownMenuItem(
                                        value: 80, child: Text('Reçu 80 mm')),
                                    DropdownMenuItem(
                                        value: 58, child: Text('Reçu 58 mm'))
                                  ],
                                  onChanged: (v) =>
                                      setState(() => paper = v ?? 80)),
                              button('Reçu PDF / impression', printReceipt,
                                  primary: true)
                            ],
                            if (!['UNKNOWN', 'PROCESSING', 'CREATED']
                                .contains(attempt!['paymentStatus']))
                              button(
                                  'Ticket suivant',
                                  () => run(() async {
                                        await api.clearPending(operatorId);
                                        if (mounted) {
                                          setState(() {
                                            attempt = null;
                                            ticket = null;
                                            code.clear();
                                          });
                                        }
                                      })),
                            const Text(
                                'Un reçu payé ne prouve pas un crédit bancaire. Aucune barrière physique n’est commandée.')
                          ])
                        else if (!agent || activeShift?['status'] != 'OPEN')
                          card([
                            title('Service de caisse requis'),
                            const Text(
                                'Un agent Péage doit ouvrir son service avant de scanner un ticket.')
                          ])
                        else ...[
                          card([
                            title('Identifier le ticket'),
                            button('Scanner avec la caméra', scan,
                                primary: true),
                            field('Référence du ticket ou scanner du terminal',
                                code),
                            button('Vérifier le ticket', lookup)
                          ]),
                          if (ticket != null)
                            card([
                              title('Ticket vérifié · source fictive'),
                              detail('Entreprise', ticket!['company']),
                              detail('Site', ticket!['site']),
                              detail('Numéro', ticket!['reference']),
                              if (ticket!['category'] != null)
                                detail('Catégorie', ticket!['category']),
                              Text(
                                  tollMoney(ticket!['total'],
                                      ticket!['currency'].toString()),
                                  style: const TextStyle(
                                      fontSize: 30,
                                      fontWeight: FontWeight.bold)),
                              detail(
                                  'Frais',
                                  tollMoney(ticket!['fee'],
                                      ticket!['currency'].toString())),
                              DropdownButtonFormField<String>(
                                  initialValue: method,
                                  decoration: const InputDecoration(
                                      labelText: 'Mode d’encaissement'),
                                  items: (ticket!['methods'] as List)
                                      .map((m) => DropdownMenuItem(
                                          value: m.toString(),
                                          child: Text(m == 'DEMO_DIGITAL'
                                              ? 'Numérique fictif'
                                              : m == 'CASH'
                                                  ? 'Espèces à remettre'
                                                  : 'Espèces préfinancées · démo')))
                                      .toList(),
                                  onChanged: (v) => setState(() {
                                        method = v ?? 'CASH';
                                        cashReceived = false;
                                      })),
                              if (method != 'DEMO_DIGITAL')
                                CheckboxListTile(
                                    contentPadding: EdgeInsets.zero,
                                    title: const Text(
                                        'Espèces reçues dans le scénario fictif'),
                                    value: cashReceived,
                                    onChanged: (v) => setState(
                                        () => cashReceived = v ?? false)),
                              button(
                                  'Confirmer le montant',
                                  pendingKey.isNotEmpty ||
                                          (method != 'DEMO_DIGITAL' &&
                                              !cashReceived)
                                      ? null
                                      : pay,
                                  primary: true)
                            ])
                        ],
                      ],
                      if (tab == 2)
                        card([
                          title('Historique autorisé'),
                          button('Actualiser', () => run(refresh)),
                          if (history.isEmpty)
                            const Text(
                                'Aucune opération dans votre périmètre.'),
                          for (final a in history)
                            ListTile(
                                contentPadding: EdgeInsets.zero,
                                title: Text(
                                    '${a['ticket']} · ${tollMoney(a['total'], a['currency'].toString())}'),
                                subtitle: Text(
                                    'Paiement : ${a['paymentStatus']}\nRèglement : ${a['settlementStatus']}'),
                                trailing: const Icon(Icons.chevron_right),
                                onTap: () => run(() async {
                                      final r =
                                          await api.call('attempts/${a['id']}');
                                      if (mounted) {
                                        setState(() {
                                          attempt = r;
                                          tab = 1;
                                        });
                                      }
                                    }))
                        ]),
                    ],
                    if (message.isNotEmpty)
                      Padding(
                          padding: const EdgeInsets.only(top: 16),
                          child: Semantics(
                              liveRegion: true,
                              child: Text(message,
                                  style: const TextStyle(
                                      color: Color(0xff8b3327),
                                      fontWeight: FontWeight.w600)))),
                  ])));
  }
}
