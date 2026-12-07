import { TransactionModulePage } from '../components/TransactionModulePage';

export default function WithdrawalsPage() {
  return (
    <TransactionModulePage
      title="Retraits"
      breadcrumb="Retraits"
      description="Gestion des retraits, échecs fournisseurs, renversements et suivi opérationnel des sorties de fonds."
      typePrefixes={['WITHDRAW']}
    />
  );
}
