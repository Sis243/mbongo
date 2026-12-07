import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

Future<String?> showRegistrationOtpDialog(BuildContext context, String phone) =>
    showDialog<String>(
        context: context, builder: (_) => _RegistrationOtpDialog(phone: phone));

class _RegistrationOtpDialog extends StatefulWidget {
  final String phone;
  const _RegistrationOtpDialog({required this.phone});
  @override
  State<_RegistrationOtpDialog> createState() => _RegistrationOtpDialogState();
}

class _RegistrationOtpDialogState extends State<_RegistrationOtpDialog> {
  final _code = TextEditingController();
  @override
  void dispose() {
    _code.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
        title: const Text('Vérifier votre numéro'),
        content: SingleChildScrollView(
            child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
              Text(
                  'Saisissez le code reçu par SMS au ${widget.phone}. La création sera confirmée par le serveur.'),
              const SizedBox(height: 16),
              TextField(
                  controller: _code,
                  autofocus: true,
                  keyboardType: TextInputType.number,
                  autofillHints: const [AutofillHints.oneTimeCode],
                  maxLength: 6,
                  inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                  decoration:
                      const InputDecoration(labelText: 'Code reçu par SMS'),
                  onChanged: (_) => setState(() {})),
            ])),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('Annuler')),
          FilledButton(
              onPressed: _code.text.length == 6
                  ? () => Navigator.pop(context, _code.text)
                  : null,
              child: const Text('Vérifier et créer')),
        ],
      );
}
