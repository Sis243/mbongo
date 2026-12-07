import 'package:flutter/material.dart';

/// Fills the route while preserving the camera image's proportions.
class KycCameraViewport extends StatelessWidget {
  final double aspectRatio;
  final Widget child;

  const KycCameraViewport(
      {super.key, required this.aspectRatio, required this.child});

  @override
  Widget build(BuildContext context) => LayoutBuilder(
        builder: (context, constraints) => SizedBox.expand(
          child: ClipRect(
            child: FittedBox(
              fit: BoxFit.cover,
              child: SizedBox(
                width: constraints.maxWidth,
                height: constraints.maxWidth / aspectRatio,
                child: child,
              ),
            ),
          ),
        ),
      );
}
