import 'dart:io';
import 'dart:ui' as ui;
import 'package:image_picker/image_picker.dart';
import 'package:path_provider/path_provider.dart';
import 'auth_service.dart';

class ProfilePhotoService {
  /// Picker files are temporary. Keep a private durable copy for the avatar.
  static Future<File> save(XFile picked, {Directory? directory}) async {
    final bytes = await picked.readAsBytes();
    if (bytes.isEmpty || bytes.length > 10 * 1024 * 1024) {
      throw const FormatException(
          'Photo vide ou trop volumineuse (10 Mo maximum).');
    }
    final codec = await ui.instantiateImageCodec(bytes, targetWidth: 1024, allowUpscaling: false);
    final frame = await codec.getNextFrame();
    final png = await frame.image.toByteData(format: ui.ImageByteFormat.png);
    frame.image.dispose();
    codec.dispose();
    if (png == null) {
      throw const FormatException('Cette image ne peut pas être ouverte.');
    }
    final base = directory ?? await getApplicationDocumentsDirectory();
    final folder = Directory('${base.path}/profile-photos');
    await folder.create(recursive: true);
    final target = File(
        '${folder.path}/avatar-${DateTime.now().microsecondsSinceEpoch}.png');
    await target.writeAsBytes(png.buffer.asUint8List(), flush: true);
    final previous = await AuthService.getProfileImagePath();
    await AuthService.setProfileImagePath(target.path);
    // Choosing an avatar never constitutes an administrative KYC verification.
    if (previous != null &&
        File(previous).parent.path == folder.path &&
        previous != target.path) {
      try {
        await File(previous).delete();
      } on FileSystemException {/* Stale cache is harmless. */}
    }
    return target;
  }
}
