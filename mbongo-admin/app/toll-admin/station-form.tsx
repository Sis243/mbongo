"use client";
import { FormEvent, useState } from 'react';
export type StationInput={name:string;currency:string;address:string;city:string;province?:string;contact?:string;beneficiaryName:string;beneficiaryBankName:string;beneficiaryAccount:string;collectionRoute:string;timezone:string};
export type StationRecord={id:string;name:string;currency:string;address?:string|null;city?:string|null;province?:string|null;contact?:string|null;beneficiaryName?:string|null;beneficiaryBankName?:string|null;pendingBankReference?:string|null;bankReference?:string|null;collectionRoute?:string;};
export default function StationForm({initial,onSave,onCancel}:{initial?:StationRecord|null;onSave:(input:StationInput)=>Promise<void>;onCancel:()=>void}){
 const [form,setForm]=useState<StationInput>({name:initial?.name??'',currency:initial?.currency??'CDF',address:initial?.address??'',city:initial?.city??'',province:initial?.province??'',contact:initial?.contact??'',beneficiaryName:initial?.beneficiaryName??'',beneficiaryBankName:initial?.beneficiaryBankName??'CADECO',beneficiaryAccount:initial?.pendingBankReference??initial?.bankReference??'',collectionRoute:initial?.collectionRoute??'UNCONFIGURED',timezone:'Africa/Kinshasa'});
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 async function submit(e:FormEvent){e.preventDefault();if(busy)return;setBusy(true);setError('');try{await onSave({...form,province:form.province?.trim()||undefined,contact:form.contact?.trim()||undefined});if(!initial)setForm(old=>({...old,name:'',address:'',city:'',province:'',contact:'',beneficiaryName:'',beneficiaryAccount:''}));}catch(e){setError(e instanceof Error?e.message:'Enregistrement impossible');}finally{setBusy(false);}}
 const fields:Array<[keyof StationInput,string,boolean,number]>=[['name','Nom du péage',true,120],['address','Adresse du péage',true,300],['city','Ville ou territoire',true,120],['province','Province',false,120],['contact','Contact du péage',false,120],['beneficiaryName','Bénéficiaire des recettes (personne ou société)',true,120],['beneficiaryBankName','Banque du bénéficiaire',true,120],['beneficiaryAccount','Numéro de compte du bénéficiaire',true,120]];
 return <form id="toll-station-form" className="card" onSubmit={submit}>
  <h2>{initial?'Modifier le péage':'Enregistrer un péage'}</h2>
  <p className="muted">Le péage est le lieu d’encaissement. Le bénéficiaire est la personne ou la société à qui les recettes doivent être versées.</p>
  {fields.map(([key,label,required,max])=><label key={key}>{label}<input value={form[key]??''} onChange={e=>setForm(old=>({...old,[key]:e.target.value}))} required={required} maxLength={max} disabled={busy}/></label>)}
  <label>Devise des recettes<select value={form.currency} disabled={busy||!!initial} onChange={e=>setForm(old=>({...old,currency:e.target.value}))}><option>CDF</option><option>USD</option></select></label>
  <label>Circuit des recettes<select value={form.collectionRoute} disabled={busy} onChange={e=>setForm(old=>({...old,collectionRoute:e.target.value}))}><option value="UNCONFIGURED">À définir par la direction</option><option value="PLATFORM_THEN_SETTLEMENT">Encaissement MBONGO puis reversement au bénéficiaire</option><option value="DIRECT_TO_BENEFICIARY">Versement direct au compte du bénéficiaire</option></select></label>
  <p className="notice">Un poste principal est créé à l’enregistrement pour y affecter les agents. Le numéro de compte reste à vérifier ; son enregistrement ne déclenche aucun versement.</p>
  {error&&<p className="error" role="alert">{error}</p>}
  <div className="row"><button className="primary" disabled={busy}>{busy?'Enregistrement…':initial?'Enregistrer les modifications':'Enregistrer le péage'}</button>{initial&&<button type="button" disabled={busy} onClick={onCancel}>Annuler</button>}</div>
 </form>;
}
