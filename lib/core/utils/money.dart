import 'package:intl/intl.dart';

class Money {
  /// Accepts French decimal commas and space grouping, never guesses commas
  /// used as thousands separators. Monetary inputs have at most two decimals.
  static double? parse(String input) {
    final text = input
        .trim()
        .replaceAll(RegExp(r'[\s\u00a0\u202f]'), '')
        .replaceAll(',', '.');
    if (!RegExp(r'^\d+(?:\.\d{1,2})?$').hasMatch(text)) return null;
    final value = double.tryParse(text);
    return value != null && value.isFinite && value > 0 ? value : null;
  }

  static String format(num value, String currency) {
    final formatter = NumberFormat("#,##0.00", "fr_FR");
    final text = formatter.format(value);
    return "${currency.isEmpty ? 'Devise inconnue' : currency} $text";
  }

  static String symbol(String currency) {
    return currency.isEmpty ? "Devise inconnue" : currency;
  }
}
