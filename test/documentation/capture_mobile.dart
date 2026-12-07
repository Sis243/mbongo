// Manual documentation capture: flutter test test/documentation/capture_mobile.dart
// No _test.dart suffix: ordinary test runs must not regenerate documentation.
import 'package:mbongo/screens/accounts/accounts_screen.dart' as s0;
import 'package:mbongo/screens/admin/admin_access_screen.dart' as s1;
import 'package:mbongo/screens/agent/agent_cashin_screen.dart' as s2;
import 'package:mbongo/screens/agent/agent_dashboard_screen.dart' as s3;
import 'package:mbongo/screens/agent/agent_payouts_screen.dart' as s4;
import 'package:mbongo/screens/agent/agent_redeem_code_screen.dart' as s5;
import 'package:mbongo/screens/agents/agents_screen.dart' as s7;
import 'package:mbongo/screens/airtime/buy_airtime_screen.dart' as s8;
import 'package:mbongo/screens/airtime/buy_airtime_success_screen.dart' as s9;
import 'package:mbongo/screens/analytics/analytics_screen.dart' as s10;
import 'package:mbongo/screens/appro/appro_mbongo_screen.dart' as s11;
import 'package:mbongo/screens/appro/approvals_screen.dart' as s12;
import 'package:mbongo/screens/bill_pay/bill_pay_screen.dart' as s14;
import 'package:mbongo/screens/business/business_account_screen.dart' as s15;
import 'package:mbongo/screens/cards/create_virtual_card_screen.dart' as s16;
import 'package:mbongo/screens/cards/topup_virtual_card_screen.dart' as s17;
import 'package:mbongo/screens/cards/virtual_card_details_screen.dart' as s18;
import 'package:mbongo/screens/cards/virtual_cards_screen.dart' as s19;
import 'package:mbongo/screens/deposit/cinetpay_deposit_screen.dart' as s20;
import 'package:mbongo/screens/deposit/deposit_method_screen.dart' as s21;
import 'package:mbongo/screens/dispute/dispute_screen.dart' as s22;
import 'package:mbongo/screens/exchange/exchange_money_screen.dart' as s23;
import 'package:mbongo/screens/exchange_rates/exchange_rates_screen.dart' as s24;
import 'package:mbongo/screens/fees/fees_screen.dart' as s25;
import 'package:mbongo/screens/forgot_pin_screen.dart' as s26;
import 'package:mbongo/screens/home_screen.dart' as s27;
import 'package:mbongo/screens/login_phone_screen.dart' as s28;
import 'package:mbongo/screens/login_screen.dart' as s29;
import 'package:mbongo/screens/merchant/merchant_api_key_screen.dart' as s31;
import 'package:mbongo/screens/merchant/merchant_dashboard_screen.dart' as s32;
import 'package:mbongo/screens/merchant/merchant_gateway_screen.dart' as s33;
import 'package:mbongo/screens/merchant/merchant_payment_screen.dart' as s34;
import 'package:mbongo/screens/merchant/merchant_transactions_screen.dart' as s36;
import 'package:mbongo/screens/merchant/pos_ticket_details_screen.dart' as s37;
import 'package:mbongo/screens/notifications/notifications_screen.dart' as s38;
import 'package:mbongo/screens/onboarding_screen.dart' as s39;
import 'package:mbongo/screens/otp_screen.dart' as s40;
import 'package:mbongo/screens/payment_links/payment_links_screen.dart' as s41;
import 'package:mbongo/screens/payment_methods/payment_methods_screen.dart' as s42;
import 'package:mbongo/screens/profile/change_pin_screen.dart' as s43;
import 'package:mbongo/screens/profile/faq_screen.dart' as s44;
import 'package:mbongo/screens/profile/kyc_status_screen.dart' as s45;
import 'package:mbongo/screens/profile/privacy_policy_screen.dart' as s46;
import 'package:mbongo/screens/profile/security_screen.dart' as s47;
import 'package:mbongo/screens/profile/settings_screen.dart' as s48;
import 'package:mbongo/screens/profile/share_profile_screen.dart' as s49;
import 'package:mbongo/screens/profile/support_screen.dart' as s50;
import 'package:mbongo/screens/profile/support_ticket_screen.dart' as s51;
import 'package:mbongo/screens/profile/update_profile_screen.dart' as s52;
import 'package:mbongo/screens/profile_screen.dart' as s53;
import 'package:mbongo/screens/qr_pay_screen.dart' as s54;
import 'package:mbongo/screens/referral/referral_screen.dart' as s55;
import 'package:mbongo/screens/register_screen.dart' as s56;
import 'package:mbongo/screens/request_money/money_request_history_screen.dart' as s57;
import 'package:mbongo/screens/request_money/request_money_screen.dart' as s58;
import 'package:mbongo/screens/request_money/request_money_success_screen.dart' as s59;
import 'package:mbongo/screens/savings/savings_screen.dart' as s60;
import 'package:mbongo/screens/toll/toll_screen.dart' as s62;
import 'package:mbongo/screens/tontine/tontine_screen.dart' as s63;
import 'package:mbongo/screens/transaction_detail_screen.dart' as s64;
import 'package:mbongo/screens/transactions_screen.dart' as s65;
import 'package:mbongo/screens/transfer/send_money_screen.dart' as s67;
import 'package:mbongo/screens/transfer/send_money_success_screen.dart' as s68;
import 'package:mbongo/screens/transfer/transfer_international_screen.dart' as s69;
import 'package:mbongo/screens/tv/tv_subscription_screen.dart' as s70;
import 'package:mbongo/screens/tv/tv_subscription_success_screen.dart' as s71;
import 'package:mbongo/screens/wallet/wallet_screen.dart' as s72;
import 'package:mbongo/screens/withdraw/withdraw_screen.dart' as s73;
import 'package:mbongo/screens/withdraw/withdraw_success_screen.dart' as s74;
import 'package:mbongo/screens/withdrawal_code/withdrawal_code_screen.dart' as s75;
import 'dart:io';
import 'dart:convert';
import 'dart:ui' as ui;
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:mbongo/core/api/dio_client.dart';
import 'package:mbongo/core/storage/app_storage.dart';
import 'package:mbongo/core/theme/app_theme.dart';
import 'package:mbongo/core/theme/mbongo_theme.dart';
import 'package:mbongo/features/auth/presentation/auth_notifier.dart';
import 'package:mbongo/features/auth/domain/app_user.dart';
import 'package:mbongo/features/wallet/presentation/wallet_notifier.dart';
import 'package:mbongo/features/wallet/domain/wallet_state.dart';
import 'package:mbongo/services/api_service.dart';

final demoTx=TxEntry(id:'tx-demo',type:'TRANSFER',label:'Envoi de démonstration',amount:2500.5,currency:'CDF',target:'+243000000002',motif:'Scénario fictif',status:'SUCCESS',isCredit:false,date:DateTime(2026,11,18,10));
final demoCard=<String,dynamic>{'id':'card-demo','holderName':'CLIENT FICTIF','last4':'4242','maskedPan':'•••• •••• •••• 4242','maskedNumber':'•••• 4242','number':'•••• 4242','currency':'CDF','balance':0,'status':'INACTIVE','brand':'DEMO','expiry':'--/--','isActive':false};
final demoReceipt=<String,dynamic>{'id':'receipt-demo','reference':'DEMONSTRATION','amount':2500.5,'currency':'CDF','status':'SUCCESS','createdAt':'2026-11-18T10:00:00Z','merchantName':'Commerce fictif','merchant':'Commerce fictif','method':'DEMO','customerRef':'Client fictif','location':'Point fictif','terminalId':'DEMO'};
class DemoAuth extends AuthNotifier {
 @override Future<AppUser?> build() async => const AppUser(id:'client-demo',name:'Client de démonstration',phone:'+243000000001',email:'client@example.invalid',kycStatus:'APPROVED',wallet:WalletInfo(id:'wallet-demo',balance:125000,currency:'CDF'));
}
class DemoWallet extends WalletNotifier {
 @override Future<WalletData?> build() async => WalletData(id:'wallet-demo',ownerId:'client-demo',balance:125000,currency:'CDF',transactions:[demoTx],extraBalances:[{'currency':'USD','balance':42.5}]);
 @override Future<void> refresh() async {}
}
class DemoApi implements DioClient {
 final calls=<String>[];
 @override Future<Map<String,dynamic>> get(String p) async {
  calls.add(p);
  if(p=='/kyc/me')return {'id':'kyc-demo','status':'APPROVED','submittedAt':'2026-11-18T10:00:00Z','reviewedAt':'2026-11-18T11:00:00Z'};
  if(p=='/users/me')return {'id':'client-demo','name':'Client de démonstration','phone':'+243000000001','email':'client@example.invalid','status':'ACTIVE'};
  if(p=='/exchange/rates')return {'buyRate':2300,'sellRate':2250,'referenceRate':2250};
  if(p=='/business-applications/me')return {'defaultRole':'CLIENT','roles':['CLIENT'],'applications':[]};
  if(p=='/business-applications/policies')return {'data':[for(final role in ['AGENT','MERCHANT']){'role':role,'configured':false,'enabled':false,'conditions':'','documents':[]}]};
  if(p=='/transactions/cash-agents')return {'data':[{'id':'agent-demo','code':'AG-DEMO','name':'Agent fictif','phone':'+243000000002','location':'Point de démonstration','dailyCashInLimit':5000000,'dailyCashOutLimit':5000000}]};
  if(p=='/transactions/agent/profit-log')return {'agentName':'Agent fictif','agentCode':'AG-DEMO','commissionBalance':1250,'commissionBalanceUSD':0,'transactions':[],'payouts':[],'summary':{}};
  if(p=='/merchant/me')return {'name':'Commerce fictif','merchantName':'Commerce fictif','merchantCode':'DEMO','phone':'+243000000001','status':'ACTIVE','balance':125000,'usdBalance':42.5,'transactions':[],'terminals':[]};
  if(p.startsWith('/analytics/spending'))return {'months':[],'categories':[],'monthlyData':[],'totalSpent':0,'totalIncome':0,'currency':'CDF','summary':{}};
  if(p=='/wallet/me')return {'id':'wallet-demo','balance':125000,'usdBalance':42.5,'currency':'CDF'};
  if(p=='/wallet/fees')return {'data':[for(final id in ['transfer','withdrawal','add-money','merchant']){'id':id,'title':'Barème de démonstration','fixedFee':0,'percentFee':0.5,'minAmount':0,'maxAmount':15000000,'dailyLimit':1000000,'monthlyLimit':30000000,'currency':'CDF'}]};
  if(p=='/inbox')return {'data':[],'items':[],'unread':0};
  if(p=='/tontines/tontine-demo')return {'id':'tontine-demo','name':'Tontine de démonstration','currency':'CDF','contributionAmount':10000,'frequency':'MONTHLY','status':'WAITING','maxMembers':4,'currentRound':1,'members':[],'contributions':[]};
  if(p=='/currencies')return {'data':[{'id':'CDF','name':'Franc congolais','code':'CDF','symbol':'CDF','rate':2250,'rateLabel':'1 USD = 2 250,00 CDF','isEnabled':true},{'id':'USD','name':'Dollar américain','code':'USD','symbol':'USD','rate':1,'isEnabled':true}]};
  if(p=='/merchant/currencies')return {'data':[{'id':'CDF','name':'Franc congolais','code':'CDF','symbol':'CDF','rate':2250,'rateLabel':'1 USD = 2 250,00 CDF','isEnabled':true},{'id':'USD','name':'Dollar américain','code':'USD','symbol':'USD','rate':1,'rateLabel':'1 USD = 1 USD','isEnabled':true}]};
  return {'data':[],'items':[],'unread':0,'unreadCount':0,'total':0,'categories':[]};
 }
 @override Future<Map<String,dynamic>> post(String p,Map<String,dynamic> b,{bool auth=true}) async {throw const ApiException('Démonstration documentaire : aucune opération envoyée.');}
 @override dynamic noSuchMethod(Invocation i)=>super.noSuchMethod(i);
}
Future<void> loadFonts() async {
 for(final pair in [('DocRoboto','C:/src/flutter/bin/cache/artifacts/material_fonts/roboto-regular.ttf'),('Roboto','C:/src/flutter/bin/cache/artifacts/material_fonts/roboto-regular.ttf'),('MaterialIcons','C:/src/flutter/bin/cache/artifacts/material_fonts/materialicons-regular.otf')]){
  final f=File(pair.$2);if(f.existsSync()){await (FontLoader(pair.$1)..addFont(Future.value(ByteData.sublistView(f.readAsBytesSync())))).load();}
 }
}
void main(){
 final results=<Map<String,dynamic>>[];
 final cases=<String,Widget Function()>{

'APP-001': () => s0.AccountsScreen(),
'APP-002': () => s1.AdminAccessScreen(),
'APP-003': () => s2.AgentCashInScreen(),
'APP-003b': () => s2.AgentCashOutScreen(),
'APP-004': () => s3.AgentDashboardScreen(),
'APP-005': () => s4.AgentPayoutsScreen(),
'APP-006': () => s5.AgentRedeemCodeScreen(),
'APP-008': () => s7.AgentsScreen(),
'APP-009': () => s8.BuyAirtimeScreen(),
'APP-010': () => s9.BuyAirtimeSuccessScreen(operatorName:'Opérateur de démonstration',phone:'+243000000001',amount:1000.5,currency:'CDF'),
'APP-011': () => s10.AnalyticsScreen(),
'APP-012': () => s11.ApproMbongoScreen(),
'APP-013': () => s12.ApprovalsScreen(),
'APP-015': () => s14.BillPayScreen(),
'APP-016': () => s15.BusinessAccountScreen(),
'APP-017': () => s16.CreateVirtualCardScreen(),
'APP-018': () => s17.TopupVirtualCardScreen(card: demoCard),
'APP-019': () => s18.VirtualCardDetailsScreen(card: demoCard),
'APP-020': () => s19.VirtualCardsScreen(),
'APP-021': () => s20.CinetpayDepositScreen(),
'APP-022': () => s21.DepositMethodScreen(),
'APP-023': () => s22.DisputeScreen(),
'APP-024': () => s23.ExchangeMoneyScreen(),
'APP-025': () => s24.ExchangeRatesScreen(),
'APP-026': () => s25.FeesScreen(),
'APP-027': () => s26.ForgotPinScreen(),
'APP-028': () => s27.HomeScreen(),
'APP-029': () => s28.LoginPhoneScreen(),
'APP-030': () => s29.LoginScreen(),
'APP-032': () => s31.MerchantApiKeyScreen(),
'APP-033': () => s32.MerchantDashboardScreen(),
'APP-034': () => s33.MerchantGatewayScreen(),
'APP-035': () => s34.MerchantPaymentScreen(),
'APP-037': () => s36.MerchantTransactionsScreen(),
'APP-038': () => s37.PosTicketDetailsScreen(receipt: demoReceipt),
'APP-039': () => s38.NotificationsScreen(),
'APP-040': () => s39.OnboardingScreen(),
'APP-041': () => s40.OtpScreen(phone: '+243000000001'),
'APP-042': () => s41.PaymentLinksScreen(),
'APP-043': () => s42.PaymentMethodsScreen(),
'APP-044': () => s43.ChangePinScreen(),
'APP-045': () => s44.FaqScreen(),
'APP-046': () => s45.KycStatusScreen(),
'APP-047': () => s46.PrivacyPolicyScreen(),
'APP-048': () => s47.SecurityScreen(),
'APP-049': () => s48.SettingsScreen(),
'APP-050': () => s49.ShareProfileScreen(),
'APP-051': () => s50.SupportScreen(),
'APP-052': () => s51.SupportTicketScreen(ticketId:'ticket-demo', subject:'Demande de démonstration'),
'APP-053': () => s52.UpdateProfileScreen(),
'APP-054': () => s53.ProfileScreen(),
'APP-055': () => s54.QrPayScreen(),
'APP-056': () => s55.ReferralScreen(),
'APP-057': () => s56.RegisterScreen(),
'APP-058': () => s57.MoneyRequestHistoryScreen(),
'APP-059': () => s58.RequestMoneyScreen(),
'APP-060': () => s59.RequestMoneySuccessScreen(amount:2500.5,currency:'CDF',channel:'MBONGO',phone:'+243000000002',reason:'Scénario fictif'),
'APP-061': () => s60.SavingsScreen(),
'APP-063': () => s62.TollScreen(),
'APP-064': () => s63.TontineScreen(),
'APP-064b': () => s63.TontineDetailScreen(tontineId:'tontine-demo'),
'APP-065': () => s64.TransactionDetailScreen(tx: demoTx),
'APP-066': () => s65.TransactionsScreen(),
'APP-068': () => s67.SendMoneyScreen(),
'APP-069': () => s68.SendMoneySuccessScreen(phone:'+243000000002',name:'Bénéficiaire fictif',amount:2500.5,currency:'CDF',reason:'Scénario fictif'),
'APP-070': () => s69.TransferInternationalScreen(),
'APP-071': () => s70.TvSubscriptionScreen(),
'APP-072': () => s71.TvSubscriptionSuccessScreen(providerName:'Fournisseur fictif',subscriberId:'DEMO',bouquetName:'Exemple',amount:25000.5,currency:'CDF'),
'APP-073': () => s72.WalletScreen(),
'APP-074': () => s73.WithdrawScreen(initialCurrency:'USD'),
'APP-075': () => s74.WithdrawSuccessScreen(mode:'Agent',currency:'CDF',amount:1250.75,reference:'DEMONSTRATION',phone:'+243000000001',agentName:'Agent fictif'),
'APP-076': () => s75.WithdrawalCodeScreen(),

 };
 for(final entry in cases.entries){testWidgets('documentation ${entry.key}',(tester)async{
  SharedPreferences.setMockInitialValues({});FlutterSecureStorage.setMockInitialValues({});
  tester.view.physicalSize=const Size(430,932);tester.view.devicePixelRatio=1;
  addTearDown(tester.view.resetPhysicalSize);addTearDown(tester.view.resetDevicePixelRatio);
  await loadFonts();final dark=entry.key!='APP-028';MbongoThemeController.setDarkMode(dark);
  final api=DemoApi();ApiService.setClientForTesting(api);final key=GlobalKey();
  final errors=<String>[];
  try {
   await tester.pumpWidget(RepaintBoundary(key:key,child:ProviderScope(overrides:[dioClientProvider.overrideWithValue(api),authProvider.overrideWith(DemoAuth.new),walletProvider.overrideWith(DemoWallet.new)],child:MaterialApp(debugShowCheckedModeBanner:false,theme:AppTheme.light(darkMode:dark).copyWith(textTheme:AppTheme.light(darkMode:dark).textTheme.apply(fontFamily:'DocRoboto')),home:Scaffold(body:entry.value())))));
   for(var n=0;n<10;n++){await tester.pump(const Duration(milliseconds:120));Object? e;while((e=tester.takeException())!=null){errors.add(e.toString().split('\n').first);}}
   await tester.runAsync(()=>precacheImage(const AssetImage('assets/icon/mbongo.png'),tester.element(find.byType(MaterialApp))));await tester.pump();
   final boundary=key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
   final file='captures/originales/mobile/${entry.key}.png';
   await tester.runAsync(()async{final image=await boundary.toImage(pixelRatio:2);final bytes=await image.toByteData(format:ui.ImageByteFormat.png);await File('docs/mbongo/$file').writeAsBytes(bytes!.buffer.asUint8List());image.dispose();});
   results.add({'id':entry.key,'file':file,'viewport':'430 × 932, facteur 2','theme':dark?'sombre':'clair','mode':'Vrai rendu Flutter de test ; API fictive, aucune opération distante','errors':errors,'api':api.calls,'texts':[for(final t in tester.widgetList<Text>(find.byType(Text)))if(t.data!=null)t.data!],'inputs':[for(final t in tester.widgetList<TextField>(find.byType(TextField)))if(t.decoration?.labelText!=null)t.decoration!.labelText! else if(t.decoration?.hintText!=null)t.decoration!.hintText!],'ok':errors.isEmpty});
  }catch(e){results.add({'id':entry.key,'ok':false,'errors':[e.toString()]});}
  await tester.pumpWidget(const SizedBox.shrink());await tester.pump(const Duration(seconds:5));
  while(tester.takeException()!=null){}
  ApiService.setClientForTesting(DioClient(AppStorage()));
  File('docs/mbongo/verification/captures-mobile.json').writeAsStringSync(const JsonEncoder.withIndent('  ').convert(results));
 });}
}
