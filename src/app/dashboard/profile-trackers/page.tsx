import ProfileTrackers from '@/components/ProfileTrackers'
import { profileDemoBatch, profileDemoConfig } from '@/lib/profiles/demo'
export const dynamic = 'force-dynamic'
export default function ProfileTrackersPage() { return <ProfileTrackers initialConfig={JSON.stringify(profileDemoConfig, null, 2)} initialBatch={JSON.stringify(profileDemoBatch(), null, 2)} /> }
