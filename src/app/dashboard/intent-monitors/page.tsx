import IntentMonitors from '@/components/IntentMonitors'
import { monitorDemoRecords } from '@/lib/monitor/demo'
export const dynamic = 'force-dynamic'
export default function IntentMonitorsPage() { return <IntentMonitors initialRecords={JSON.stringify(monitorDemoRecords(), null, 2)} /> }
