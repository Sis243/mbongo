import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mbongo/widgets/auth/kyc_camera_viewport.dart';

void main() {
  for (final size in [const Size(390, 844), const Size(844, 390)]) {
    for (final ratio in [3 / 4, 4 / 3, 9 / 16]) {
      testWidgets('camera covers $size with preview ratio $ratio',
          (tester) async {
        tester.view.physicalSize = size;
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);
        const previewKey = Key('preview');
        await tester.pumpWidget(MaterialApp(
          home: Scaffold(
            body: KycCameraViewport(
              aspectRatio: ratio,
              child: const ColoredBox(key: previewKey, color: Colors.blue),
            ),
          ),
        ));
        final preview = tester.getRect(find.byKey(previewKey));
        expect(preview.left, lessThanOrEqualTo(0.01));
        expect(preview.top, lessThanOrEqualTo(0.01));
        expect(preview.right, greaterThanOrEqualTo(size.width - 0.01));
        expect(preview.bottom, greaterThanOrEqualTo(size.height - 0.01));
        expect(preview.width / preview.height, closeTo(ratio, 0.001));
        expect(tester.takeException(), isNull);
      });
    }
  }
}
