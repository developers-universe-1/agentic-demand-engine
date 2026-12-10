import IntentSearch from '@/components/IntentSearch'
import { demoProspects } from '@/lib/intent/demo'
export const dynamic = 'force-dynamic'
export default function IntentSearchPage() {
  return <IntentSearch initialRecords={JSON.stringify(demoProspects(), null, 2)} />
}
