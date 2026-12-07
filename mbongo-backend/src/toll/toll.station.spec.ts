import { tollSchemas } from './toll.controller';
describe('toll station registration contract',()=>{
 const input={name:'Péage Exemple',address:'Route Exemple 12',city:'Kinshasa',currency:'CDF',beneficiaryName:'Bénéficiaire Exemple',beneficiaryBankName:'CADECO',beneficiaryAccount:'REFERENCE-EXEMPLE'};
 test('requires a station address, beneficiary and destination account; does not infer a collection route',()=>{const r=tollSchemas.station.parse(input);expect(r.collectionRoute).toBe('UNCONFIGURED');expect(r.timezone).toBe('Africa/Kinshasa');});
 test.each(['address','city','beneficiaryName','beneficiaryBankName','beneficiaryAccount'])('rejects an empty %s',key=>expect(tollSchemas.station.safeParse({...input,[key]:''}).success).toBe(false));
 test('refuses client amounts and an invented settlement instruction',()=>{expect(tollSchemas.station.safeParse({...input,amount:'5000'}).success).toBe(false);expect(tollSchemas.station.safeParse({...input,collectionRoute:'AUTOMATIC_BANK_CREDIT'}).success).toBe(false);});
});
