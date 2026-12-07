class TxEntry {
  final String id;
  final String type;
  final String label;
  final double amount;
  final double? fee;
  final String currency;
  final String target;
  final String motif;
  final String status;
  final bool isCredit;
  final DateTime date;

  const TxEntry({
    required this.id,
    required this.type,
    required this.label,
    required this.amount,
    this.fee,
    required this.currency,
    required this.target,
    required this.motif,
    required this.status,
    required this.isCredit,
    required this.date,
  });

  factory TxEntry.fromMap(Map<String, dynamic> m) {
    final amount = m['amount'];
    if (amount is! num || !amount.isFinite) {
      throw const FormatException('Montant de transaction indisponible');
    }
    final type = (m['type'] ?? '').toString().toLowerCase();
    final isCredit = m['isCredit'] == true ||
        type == 'depot' ||
        type == 'reception' ||
        type == 'demande_argent';
    final counterparty = m['counterpartyName']?.toString();
    final senderName = m['senderName']?.toString();
    final receiverName = m['receiverName']?.toString();
    final label =
        _buildLabel(type, isCredit, counterparty, senderName, receiverName) ??
            m['label']?.toString() ??
            m['description']?.toString() ??
            type;
    return TxEntry(
      id: m['id']?.toString() ?? '',
      type: type,
      label: label,
      amount: amount.toDouble(),
      fee: m['fee'] is num ? (m['fee'] as num).toDouble() : null,
      currency: m['currency']?.toString() ?? '',
      target: m['counterpartyPhone']?.toString() ??
          m['target']?.toString() ??
          m['receiverPhone']?.toString() ??
          '',
      motif: m['motif']?.toString() ?? m['description']?.toString() ?? '',
      status: m['status']?.toString() ?? 'UNKNOWN',
      isCredit: isCredit,
      date: m['date'] != null
          ? DateTime.tryParse(m['date'].toString()) ?? DateTime.now()
          : m['createdAt'] != null
              ? DateTime.tryParse(m['createdAt'].toString()) ?? DateTime.now()
              : DateTime.now(),
    );
  }

  static String? _buildLabel(
    String type,
    bool isCredit,
    String? counterparty,
    String? senderName,
    String? receiverName,
  ) {
    if (type.contains('transfer')) {
      if (isCredit && senderName != null && senderName.isNotEmpty) {
        return 'Reçu de $senderName';
      }
      if (!isCredit && receiverName != null && receiverName.isNotEmpty) {
        return 'Envoyé à $receiverName';
      }
      if (counterparty != null && counterparty.isNotEmpty) {
        return isCredit ? 'Reçu de $counterparty' : 'Envoyé à $counterparty';
      }
    }
    if (type.contains('deposit') || type.contains('add-money')) return 'Dépôt';
    if (type.contains('withdraw')) return 'Retrait';
    if (type.contains('airtime')) return 'Recharge airtime';
    if (type.contains('tv')) return 'Abonnement TV';
    if (type.contains('merchant') || type.contains('pos')) {
      return 'Paiement marchand';
    }
    if (type.contains('payment_link')) {
      return isCredit ? 'Lien de paiement reçu' : 'Lien de paiement payé';
    }
    if (type.contains('bill')) return 'Paiement facture';
    if (type.contains('exchange')) return 'Change de devises';
    if (type.contains('tontine')) {
      if (type.contains('refund')) return 'Remboursement Likelemba';
      return isCredit ? 'Pot Likelemba reçu' : 'Cotisation Likelemba';
    }
    if (type.contains('request') || type.contains('demande')) {
      return 'Demande d\'argent';
    }
    return null;
  }

  Map<String, dynamic> toMap() => {
        'id': id,
        'type': type,
        'label': label,
        'amount': amount,
        if (fee != null) 'fee': fee,
        'currency': currency,
        'target': target,
        'motif': motif,
        'status': status,
        'isCredit': isCredit,
        'date': date.toIso8601String(),
      };
}

class WalletData {
  final String id;
  final double balance;
  final String currency;
  final List<TxEntry> transactions;
  // Extra balances for multi-currency display: [{currency: 'USD', balance: 0.0}, ...]
  final List<Map<String, dynamic>> extraBalances;
  // true quand les données viennent du cache local (hors ligne)
  final bool fromCache;
  final bool balanceKnown;
  final bool transactionsKnown;
  final String? ownerId;
  final DateTime? asOf;

  const WalletData({
    required this.id,
    required this.balance,
    required this.currency,
    required this.transactions,
    this.extraBalances = const [],
    this.fromCache = false,
    this.balanceKnown = true,
    this.transactionsKnown = true,
    this.ownerId,
    this.asOf,
  });

  WalletData copyWith({
    double? balance,
    List<TxEntry>? transactions,
    List<Map<String, dynamic>>? extraBalances,
  }) =>
      WalletData(
        id: id,
        balance: balance ?? this.balance,
        currency: currency,
        transactions: transactions ?? this.transactions,
        extraBalances: extraBalances ?? this.extraBalances,
        fromCache: fromCache,
        balanceKnown: balanceKnown,
        transactionsKnown: transactionsKnown,
        ownerId: ownerId,
        asOf: asOf,
      );

  double? balanceFor(String requestedCurrency) {
    if (requestedCurrency == currency) {
      return balanceKnown && balance.isFinite ? balance : null;
    }
    for (final item in extraBalances) {
      if (item['currency'] == requestedCurrency) {
        final value = item['balance'];
        return value is num && value.isFinite ? value.toDouble() : null;
      }
    }
    return null;
  }

  double? incomingFor(String requestedCurrency) => transactionsKnown
      ? transactions
          .where((tx) =>
              tx.currency == requestedCurrency &&
              tx.isCredit &&
              tx.status.toUpperCase() == 'SUCCESS')
          .fold<double>(0, (sum, tx) => sum + tx.amount)
      : null;

  double? outgoingFor(String requestedCurrency) => transactionsKnown
      ? transactions
          .where((tx) =>
              tx.currency == requestedCurrency &&
              !tx.isCredit &&
              tx.status.toUpperCase() == 'SUCCESS')
          .fold<double>(0, (sum, tx) => sum + tx.amount)
      : null;

  double get totalOutgoing => outgoingFor(currency) ?? 0;

  double get totalIncoming => incomingFor(currency) ?? 0;

  int get pendingCount =>
      transactions.where((t) => t.status.toUpperCase() == 'PENDING').length;
}
