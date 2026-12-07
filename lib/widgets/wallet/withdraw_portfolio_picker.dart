import 'package:flutter/material.dart';
import '../../core/utils/money.dart';
import '../../features/wallet/domain/wallet_state.dart';

class WithdrawPortfolioPicker extends StatelessWidget {
  final WalletData? wallet;
  final String? selectedCurrency;
  final ValueChanged<String> onChanged;
  const WithdrawPortfolioPicker(
      {super.key,
      required this.wallet,
      required this.selectedCurrency,
      required this.onChanged});

  @override
  Widget build(BuildContext context) => Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('Portefeuille à utiliser',
              style: Theme.of(context).textTheme.titleMedium),
          const SizedBox(height: 10),
          Row(children: [
            for (final currency in ['CDF', 'USD']) ...[
              if (currency == 'USD') const SizedBox(width: 12),
              Expanded(child: Builder(builder: (_) {
                final balance = wallet?.balanceFor(currency);
                final selected = selectedCurrency == currency;
                return Semantics(
                    selected: selected,
                    child: OutlinedButton(
                      key: ValueKey('withdraw-portfolio-$currency'),
                      onPressed:
                          balance == null ? null : () => onChanged(currency),
                      style: OutlinedButton.styleFrom(
                          side: BorderSide(
                              color: selected
                                  ? Theme.of(context).colorScheme.primary
                                  : Theme.of(context).dividerColor,
                              width: selected ? 2 : 1),
                          padding: const EdgeInsets.symmetric(
                              horizontal: 10, vertical: 16)),
                      child: Column(children: [
                        Row(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              if (selected) ...[
                                const Icon(Icons.check_circle, size: 18),
                                const SizedBox(width: 6)
                              ],
                              Text(currency,
                                  style: const TextStyle(
                                      fontSize: 18,
                                      fontWeight: FontWeight.w700)),
                            ]),
                        const SizedBox(height: 8),
                        Text(
                            balance == null
                                ? 'Solde indisponible'
                                : Money.format(balance, currency),
                            textAlign: TextAlign.center,
                            style: const TextStyle(fontSize: 13)),
                      ]),
                    ));
              })),
            ]
          ]),
          if (selectedCurrency == null)
            const Padding(
                padding: EdgeInsets.only(top: 8),
                child: Text(
                    'Choisissez le portefeuille CDF ou USD avant de saisir votre retrait.')),
        ],
      );
}
