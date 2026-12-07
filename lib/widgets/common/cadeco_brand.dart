import 'package:flutter/material.dart';
import 'dart:math' as math;
import '../../core/theme/mbongo_theme.dart';

/// Preserve the complete artwork and its transparency, adapting ink to the shell.
class CadecoBrand extends StatefulWidget {
  final double width;
  final bool showCaption;
  final Color? color;
  final Color? captionColor;
  final bool animate;
  const CadecoBrand(
      {super.key,
      this.width = 176,
      this.showCaption = true,
      this.color,
      this.captionColor,
      this.animate = true});
  @override
  State<CadecoBrand> createState() => _CadecoBrandState();
}

class _CadecoBrandState extends State<CadecoBrand>
    with SingleTickerProviderStateMixin {
  late final AnimationController _appearance = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 2800),
  );
  bool _started = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final reduced = MediaQuery.disableAnimationsOf(context);
    if (!widget.animate || reduced) {
      _appearance.stop();
      _appearance.value = 1;
      _started = true;
    } else if (!_started) {
      _started = true;
      _appearance.forward();
    }
  }

  @override
  void dispose() {
    _appearance.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final ink = widget.color ??
        (Theme.of(context).brightness == Brightness.dark ||
                MbongoThemeController.current.shellBottom.computeLuminance() <
                    0.5
            ? Colors.white
            : const Color(0xFF0000AF));
    return Semantics(
      label: 'CADECO SA. Votre banque de proximité',
      image: true,
      excludeSemantics: true,
      child: RepaintBoundary(
        child: AnimatedBuilder(
          animation: _appearance,
          builder: (context, _) {
            final t = _appearance.value;
            final reveal = Curves.easeOutCubic.transform((t / .48).clamp(0, 1));
            final caption =
                Curves.easeOutCubic.transform(((t - .18) / .42).clamp(0, 1));
            final wave = math.sin(t * math.pi * 4) * (1 - t) * 3;
            return SizedBox(
              width: widget.width,
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                Opacity(
                  opacity: reveal,
                  child: Transform.translate(
                    offset: Offset(-28 * (1 - reveal) + wave, 0),
                    child: ShaderMask(
                      blendMode: BlendMode.srcIn,
                      shaderCallback: (rect) => LinearGradient(
                        begin: Alignment(-3 + t * 6, -.3),
                        end: Alignment(-1 + t * 6, .3),
                        colors: [
                          ink.withValues(alpha: .75 + t * .25),
                          ink,
                          ink.withValues(alpha: .75 + t * .25)
                        ],
                      ).createShader(rect),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 10, vertical: 4),
                        child: Image.asset('assets/images/cadeco_logo.png',
                            width: widget.width - 20,
                            height: (widget.width - 20) * 307 / 1200,
                            color: ink,
                            colorBlendMode: BlendMode.srcIn,
                            fit: BoxFit.contain),
                      ),
                    ),
                  ),
                ),
                if (widget.showCaption) ...[
                  const SizedBox(height: 3),
                  Opacity(
                    opacity: caption,
                    child: Transform.translate(
                      offset: Offset(20 * (1 - caption) - wave * .45, 0),
                      child: Text('Votre banque de proximité',
                          textAlign: TextAlign.center,
                          style: TextStyle(
                              color: widget.captionColor ?? ink,
                              fontSize:
                                  11 * (widget.width / 176).clamp(.85, 1.16),
                              fontWeight: FontWeight.w600)),
                    ),
                  ),
                ],
              ]),
            );
          },
        ),
      ),
    );
  }
}
