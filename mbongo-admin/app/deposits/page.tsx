import { TransactionModulePage } from '../components/TransactionModulePage';

export default function DepositsPage() {
  return (
    <TransactionModulePage
      title="Dépôts"
      breadcrumb="Dépôts"
      description="Suivi des dépôts mobile money, cash, banque et passerelles avec contrôle des statuts de règlement."
      typePrefixes={['DEPOSIT']}
    />
  );
}
