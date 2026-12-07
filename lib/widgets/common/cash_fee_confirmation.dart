import 'package:flutter/material.dart';

import '../../core/utils/money.dart';
import 'transaction_confirm_sheet.dart';

Future<bool> confirmCashFees(BuildContext context, Map<String, dynamic> quote,
    {bool withdrawal = false, List<ConfirmRow> extraRows = const []}) {
  final currency = quote['currency'] as String;
  return showTransactionConfirmSheet(
    context: context,
    title: withdrawal ? 'Préparer un retrait en espèces' : 'Confirmer le dépôt',
    icon: Icons.payments_outlined,
    rows: [
      ConfirmRow(
          label: withdrawal ? 'Espèces à recevoir' : 'Montant crédité',
          value: Money.format((quote['amount'] as num).toDouble(), currency)),
      ConfirmRow(
          label: 'Frais',
          value: Money.format((quote['fee'] as num).toDouble(), currency)),
      ConfirmRow(
          label: withdrawal ? 'Total débité du wallet' : 'Total à payer',
          value: Money.format((quote['total'] as num).toDouble(), currency),
          bold: true),
      ...extraRows,
      if (withdrawal)
        const ConfirmRow(
            label: 'Débit', value: 'À la validation du code par l’agent'),
    ],
  );
}
