import 'package:flutter/material.dart';
import 'package:mobile_scanner/mobile_scanner.dart';

class TollTicketScanner extends StatefulWidget {
  const TollTicketScanner({super.key});
  @override
  State<TollTicketScanner> createState() => _TollTicketScannerState();
}

class _TollTicketScannerState extends State<TollTicketScanner> {
  final controller = MobileScannerController(formats: [
    BarcodeFormat.qrCode,
    BarcodeFormat.code128,
    BarcodeFormat.ean13,
    BarcodeFormat.pdf417
  ]);
  bool taken = false;
  @override
  void dispose() {
    controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
      appBar: AppBar(title: const Text('Scanner un ticket Péage')),
      body: Column(children: [
        const Padding(
            padding: EdgeInsets.all(18),
            child: Text(
                'La lecture identifie un ticket. Aucun paiement n’est déclenché automatiquement.')),
        Expanded(
            child: MobileScanner(
                controller: controller,
                onDetect: (capture) {
                  if (taken) return;
                  for (final barcode in capture.barcodes) {
                    final code = barcode.rawValue;
                    if (code != null && code.isNotEmpty) {
                      taken = true;
                      Navigator.pop(context, code);
                      break;
                    }
                  }
                },
                errorBuilder: (context, error) => Center(
                    child: Padding(
                        padding: const EdgeInsets.all(24),
                        child:
                            Column(mainAxisSize: MainAxisSize.min, children: [
                          const Icon(Icons.no_photography_outlined, size: 42),
                          const SizedBox(height: 16),
                          const Text(
                              'Caméra indisponible ou permission refusée. Revenez pour saisir la référence du ticket.'),
                          TextButton(
                              onPressed: () => Navigator.pop(context),
                              child: const Text('Saisir une référence'))
                        ]))))),
      ]));
}
