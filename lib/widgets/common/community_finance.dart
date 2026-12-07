import 'package:flutter/material.dart';
import '../../core/theme/mbongo_theme.dart';

const likelembaAccent = Color(0xFFE6BA70);
const savingsAccent = Color(0xFF7DCBB5);

Color communityText() => MbongoThemeController.darkModeEnabled.value
    ? const Color(0xFFF2F5F8)
    : const Color(0xFF132B3F);
Color communityMuted() => MbongoThemeController.darkModeEnabled.value
    ? const Color(0xFFADBCC9)
    : const Color(0xFF526979);

/// A shared visual language for personal savings and collective savings.
class CommunityHero extends StatelessWidget {
  final String eyebrow, title, subtitle;
  final IconData icon;
  final Color accent;
  final List<Widget> metrics;
  const CommunityHero(
      {super.key,
      required this.eyebrow,
      required this.title,
      required this.subtitle,
      required this.icon,
      required this.accent,
      this.metrics = const []});

  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.all(24),
        decoration: BoxDecoration(
          gradient: const LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: [Color(0xFF204658), Color(0xFF112E41)]),
          borderRadius: BorderRadius.circular(28),
          border: Border.all(color: Colors.white.withValues(alpha: .1)),
        ),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                    color: accent.withValues(alpha: .14),
                    borderRadius: BorderRadius.circular(14)),
                child: Icon(icon, color: accent, size: 23)),
            const SizedBox(width: 12),
            Expanded(
                child: Text(eyebrow.toUpperCase(),
                    style: TextStyle(
                        color: accent,
                        fontSize: 10,
                        letterSpacing: 2,
                        fontWeight: FontWeight.w700))),
          ]),
          const SizedBox(height: 22),
          Text(title,
              style: const TextStyle(
                  color: Colors.white,
                  fontSize: 29,
                  height: 1.14,
                  letterSpacing: -.7,
                  fontWeight: FontWeight.w700)),
          const SizedBox(height: 10),
          Text(subtitle,
              style: const TextStyle(
                  color: Color(0xFFC0D1DD), fontSize: 13, height: 1.6)),
          if (metrics.isNotEmpty) ...[
            const SizedBox(height: 22),
            Container(height: 1, color: Colors.white.withValues(alpha: .12)),
            const SizedBox(height: 18),
            Wrap(spacing: 28, runSpacing: 16, children: metrics),
          ],
        ]),
      );
}

class CommunityMetric extends StatelessWidget {
  final String label, value;
  const CommunityMetric({super.key, required this.label, required this.value});
  @override
  Widget build(BuildContext context) =>
      Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(label,
            style: const TextStyle(color: Color(0xFFB9CBD6), fontSize: 11)),
        const SizedBox(height: 5),
        Text(value,
            style: const TextStyle(
                color: Colors.white,
                fontSize: 20,
                fontWeight: FontWeight.w700)),
      ]);
}

class CommunityProgress extends StatelessWidget {
  final double value;
  final Color color;
  const CommunityProgress(
      {super.key, required this.value, required this.color});
  @override
  Widget build(BuildContext context) => Semantics(
        label: 'Progression',
        value: '${(value * 100).round()} %',
        child: SizedBox(
            width: 62,
            height: 62,
            child: Stack(alignment: Alignment.center, children: [
              SizedBox.expand(
                  child: CircularProgressIndicator(
                      value: value.clamp(0, 1),
                      strokeWidth: 4,
                      strokeCap: StrokeCap.round,
                      color: color,
                      backgroundColor: color.withValues(alpha: .13))),
              Text('${(value * 100).round()} %',
                  style: TextStyle(
                      color: communityText(),
                      fontSize: 12,
                      fontWeight: FontWeight.w700)),
            ])),
      );
}
