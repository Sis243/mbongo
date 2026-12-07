import 'package:flutter/material.dart';
import '../../core/theme/mbongo_theme.dart';
import '../../widgets/common/community_finance.dart';
import '../../widgets/common/mbongo_sub_app_bar.dart';
import '../../widgets/common/service_brand.dart';

class TvSubscriptionScreen extends StatefulWidget {
  const TvSubscriptionScreen({super.key});
  @override
  State<TvSubscriptionScreen> createState() => _TvSubscriptionScreenState();
}

class _TvSubscriptionScreenState extends State<TvSubscriptionScreen> {
  String _selected = 'Canal+';
  @override
  Widget build(BuildContext context) {
    final palette = MbongoThemeController.current;
    return Scaffold(
      backgroundColor: palette.shellBottom,
      appBar: MbongoSubAppBar(title: 'Abonnements TV'),
      body: ListView(
          padding: const EdgeInsets.fromLTRB(20, 12, 20, 32),
          children: [
            const CommunityHero(
                eyebrow: 'Télévision & divertissement',
                title: 'Vos programmes\npréférés, réunis.',
                subtitle: 'Retrouvez vos fournisseurs TV dans Mbongo.',
                icon: Icons.live_tv_outlined,
                accent: likelembaAccent),
            const SizedBox(height: 26),
            Text('Choisissez votre fournisseur',
                style: TextStyle(
                    color: communityText(),
                    fontSize: 17,
                    fontWeight: FontWeight.w700)),
            const SizedBox(height: 14),
            LayoutBuilder(
                builder: (context, constraints) => Wrap(
                    spacing: 12,
                    runSpacing: 12,
                    children: ServiceBrand.assets.keys
                        .map((name) => SizedBox(
                              width: (constraints.maxWidth - 12) / 2,
                              child: Semantics(
                                selected: name == _selected,
                                button: true,
                                child: Material(
                                    color: palette.panel,
                                    borderRadius: BorderRadius.circular(20),
                                    child: InkWell(
                                      borderRadius: BorderRadius.circular(20),
                                      onTap: () =>
                                          setState(() => _selected = name),
                                      child: Container(
                                          padding: const EdgeInsets.all(16),
                                          decoration: BoxDecoration(
                                              borderRadius:
                                                  BorderRadius.circular(20),
                                              border: Border.all(
                                                  color: name == _selected
                                                      ? likelembaAccent
                                                      : communityMuted()
                                                          .withValues(
                                                              alpha: .18))),
                                          child: Column(children: [
                                            ServiceBrand(
                                                name: name,
                                                width: 110,
                                                height: 58),
                                            const SizedBox(height: 12),
                                            Text(name,
                                                style: TextStyle(
                                                    color: communityText(),
                                                    fontWeight:
                                                        FontWeight.w700)),
                                            const SizedBox(height: 5),
                                            Text('Bientôt disponible',
                                                style: TextStyle(
                                                    color: communityMuted(),
                                                    fontSize: 10)),
                                          ])),
                                    )),
                              ),
                            ))
                        .toList())),
            const SizedBox(height: 24),
            Container(
                padding: const EdgeInsets.all(20),
                decoration: BoxDecoration(
                    color: palette.panel,
                    borderRadius: BorderRadius.circular(22)),
                child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(children: [
                        const Icon(Icons.info_outline_rounded,
                            color: likelembaAccent, size: 21),
                        const SizedBox(width: 10),
                        Expanded(
                            child: Text('Paiement $_selected en préparation',
                                style: TextStyle(
                                    color: communityText(),
                                    fontWeight: FontWeight.w700)))
                      ]),
                      const SizedBox(height: 12),
                      Text(
                          'Le réabonnement sera disponible après la connexion et la validation du service. Les bouquets et les tarifs confirmés seront alors affichés ici. Aucun montant n’est débité.',
                          style: TextStyle(
                              color: communityMuted(),
                              fontSize: 13,
                              height: 1.6)),
                    ])),
          ]),
    );
  }
}
