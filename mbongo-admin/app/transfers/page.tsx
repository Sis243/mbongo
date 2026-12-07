import { TransactionModulePage } from '../components/TransactionModulePage';

export default function TransfersPage() {
  return (
    <TransactionModulePage
      title="Transferts"
      breadcrumb="Transferts"
      description="Supervision des transferts internes wallet vers wallet, statuts, montants et renversements audites."
      typePrefixes={['TRANSFER']}
    />
  );
}
