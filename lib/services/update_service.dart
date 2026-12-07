import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/theme/app_colors.dart';
import 'api_service.dart';

typedef UpdateCheck = Future<UpdateInfo> Function();
typedef UpdateLauncher = Future<bool> Function(Uri);

final appUpdateCheckProvider = Provider<UpdateCheck>(
  (ref) => UpdateService.checkForUpdate,
);
final appUpdateLauncherProvider = Provider<UpdateLauncher>(
  (ref) => (uri) => launchUrl(uri, mode: LaunchMode.externalApplication),
);

class UpdateInfo {
  final bool hasUpdate;
  final bool forceUpdate;
  final String latestVersion;
  final int? buildNumber;
  final String? downloadUrl;
  final String message;

  const UpdateInfo(
      {required this.hasUpdate,
      required this.forceUpdate,
      required this.latestVersion,
      this.buildNumber,
      this.downloadUrl,
      this.message = 'Une nouvelle version de MBONGO est disponible.'});

  String get promptKey => '$latestVersion+$buildNumber:$forceUpdate';

  Uri? get downloadUri {
    final uri = Uri.tryParse(downloadUrl ?? '');
    if (uri == null ||
        uri.scheme != 'https' ||
        uri.host != 'mbongo-landing.vercel.app' ||
        uri.userInfo.isNotEmpty ||
        uri.port != 443 ||
        uri.hasFragment ||
        uri.path != '/downloads/mbongo-$latestVersion.apk') {
      return null;
    }
    return uri;
  }

  factory UpdateInfo.fromResponse(
    Map<String, dynamic> response, {
    required String currentVersion,
    required String currentBuild,
  }) {
    final latest = response['latestVersion']?.toString() ?? '';
    final pattern = RegExp(r'^\d+\.\d+\.\d+$');
    final valid = pattern.hasMatch(latest) && pattern.hasMatch(currentVersion);
    var comparison = 0;
    if (valid) {
      final offered = latest.split('.').map(int.parse).toList();
      final installed = currentVersion.split('.').map(int.parse).toList();
      for (var i = 0; i < 3; i++) {
        comparison = offered[i].compareTo(installed[i]);
        if (comparison != 0) break;
      }
    }
    final rawBuild = int.tryParse('${response['buildNumber']}');
    final build = rawBuild != null && rawBuild > 0 ? rawBuild : null;
    final installedBuild = int.tryParse(currentBuild);
    final newer = valid &&
        (comparison > 0 ||
            (comparison == 0 &&
                build != null &&
                installedBuild != null &&
                build > installedBuild));
    final candidate = UpdateInfo(
        hasUpdate: newer,
        forceUpdate: response['forceUpdate'] == true,
        latestVersion: latest,
        buildNumber: build,
        downloadUrl: response['downloadUrl']?.toString(),
        message: response['message']?.toString().trim().isNotEmpty == true
            ? response['message'].toString().trim()
            : 'Une nouvelle version de MBONGO est disponible.');
    return UpdateInfo(
        hasUpdate: newer && candidate.downloadUri != null,
        forceUpdate: candidate.forceUpdate,
        latestVersion: latest,
        buildNumber: build,
        downloadUrl: candidate.downloadUrl,
        message: candidate.message);
  }
}

class UpdateService {
  static Future<UpdateInfo> checkForUpdate() async {
    final installed = await PackageInfo.fromPlatform();
    final response =
        await ApiService.getAppVersion().timeout(const Duration(seconds: 8));
    return UpdateInfo.fromResponse(response,
        currentVersion: installed.version, currentBuild: installed.buildNumber);
  }

  static Future<void> showUpdateDialog(BuildContext context, UpdateInfo info,
      {required UpdateLauncher launch}) async {
    await showDialog<void>(
        context: context,
        barrierDismissible: !info.forceUpdate,
        builder: (_) => _UpdateDialog(info: info, launch: launch));
  }
}

class _UpdateDialog extends StatefulWidget {
  final UpdateInfo info;
  final UpdateLauncher launch;
  const _UpdateDialog({required this.info, required this.launch});
  @override
  State<_UpdateDialog> createState() => _UpdateDialogState();
}

class _UpdateDialogState extends State<_UpdateDialog> {
  bool _opening = false;
  String? _error;

  Future<void> _download() async {
    if (_opening) return;
    setState(() {
      _opening = true;
      _error = null;
    });
    var opened = false;
    try {
      final uri = widget.info.downloadUri;
      if (uri != null) opened = await widget.launch(uri);
    } catch (_) {
      // Keep the dialog available for a retry if no browser can open the link.
    }
    if (!mounted) return;
    setState(() {
      _opening = false;
      if (!opened) _error = 'Impossible d’ouvrir le téléchargement. Réessayez.';
    });
    if (opened && !widget.info.forceUpdate) Navigator.of(context).pop();
  }

  @override
  Widget build(BuildContext context) {
    final info = widget.info;
    return PopScope(
        canPop: !info.forceUpdate,
        child: AlertDialog(
          backgroundColor: const Color(0xFF0D1B2A),
          shape:
              RoundedRectangleBorder(borderRadius: BorderRadius.circular(22)),
          title: const Text('Mise à jour disponible',
              textAlign: TextAlign.center,
              style: TextStyle(
                  color: AppColors.text, fontWeight: FontWeight.w800)),
          content: SingleChildScrollView(
              child: Column(mainAxisSize: MainAxisSize.min, children: [
            const Icon(Icons.system_update_rounded,
                color: AppColors.primary, size: 44),
            const SizedBox(height: 12),
            Text('Version ${info.latestVersion}',
                style: const TextStyle(
                    color: AppColors.green, fontWeight: FontWeight.w700)),
            const SizedBox(height: 12),
            Text(info.message,
                textAlign: TextAlign.center,
                style: const TextStyle(color: AppColors.text)),
            const SizedBox(height: 12),
            const Text(
                'Téléchargez la nouvelle version, puis ouvrez le fichier et confirmez la mise à jour sur votre téléphone.',
                textAlign: TextAlign.center,
                style: TextStyle(color: AppColors.textSoft, fontSize: 13)),
            if (_error != null) ...[
              const SizedBox(height: 12),
              Text(_error!,
                  semanticsLabel: _error,
                  textAlign: TextAlign.center,
                  style: const TextStyle(color: Colors.orangeAccent)),
            ],
          ])),
          actionsAlignment: MainAxisAlignment.center,
          actions: [
            if (!info.forceUpdate)
              TextButton(
                  onPressed:
                      _opening ? null : () => Navigator.of(context).pop(),
                  child: const Text('Plus tard',
                      style: TextStyle(color: AppColors.textSoft))),
            ElevatedButton.icon(
                onPressed: _opening ? null : _download,
                icon: const Icon(Icons.download_rounded),
                label: Text(_opening ? 'Ouverture…' : 'Mettre à jour'),
                style: ElevatedButton.styleFrom(
                    backgroundColor: AppColors.primary,
                    foregroundColor: Colors.white)),
          ],
        ));
  }
}
