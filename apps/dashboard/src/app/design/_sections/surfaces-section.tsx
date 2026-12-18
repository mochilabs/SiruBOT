import { ListDetailLayout } from "@/components/layout/list-detail-layout";
import { SupportingPaneLayout } from "@/components/layout/supporting-pane-layout";

import { SectionHeader, Showcase, ShowcaseRow } from "./shared";

export function SurfacesSection() {
	return (
		<>
			<SectionHeader
				id="surfaces"
				title="Surfaces"
				description="배경과 표면 위계"
			/>
			<Showcase>
				<ShowcaseRow label="Surface layers" block>
					<div className="grid grid-cols-2 gap-3 rounded-card bg-background p-3 sm:grid-cols-4">
						<div className="h-24 rounded-card border border-border bg-background p-3 text-xs font-medium text-muted-foreground">bg-background</div>
						<div className="h-24 rounded-card border border-border bg-card p-3 text-xs font-medium text-muted-foreground">bg-card (= surface-1)</div>
						<div className="h-24 rounded-card border border-border bg-surface-1 p-3 text-xs font-medium text-muted-foreground">bg-surface-1</div>
						<div className="h-24 rounded-card border border-border bg-surface-2 p-3 text-xs font-medium text-muted-foreground">bg-surface-2</div>
						<div className="h-24 rounded-card border border-border bg-surface-3 p-3 text-xs font-medium text-muted-foreground">bg-surface-3</div>
						<div className="h-24 rounded-card border border-border bg-popover p-3 text-xs font-medium text-muted-foreground">bg-popover (= surface-1)</div>
						<div className="h-24 rounded-card border border-border bg-input p-3 text-xs font-medium text-muted-foreground">bg-input</div>
						<div className="h-24 rounded-card border border-border bg-muted p-3 text-xs font-medium text-muted-foreground">bg-muted (= surface-2)</div>
					</div>
				</ShowcaseRow>
			</Showcase>
			<Showcase>
				<ShowcaseRow label="ListDetailLayout (840px부터 2판)" block>
					<ListDetailLayout
						listLabel="목록 예시"
						list={<div className="h-32 rounded-card bg-surface-2 p-3 text-xs font-medium text-muted-foreground">list · --pane-list</div>}
						detail={<div className="h-32 rounded-card bg-surface-2 p-3 text-xs font-medium text-muted-foreground">detail · 1fr</div>}
					/>
				</ShowcaseRow>
				<ShowcaseRow label="SupportingPaneLayout (840px부터 고정 보조 판)" block>
					<SupportingPaneLayout
						supportLabel="보조 판 예시"
						main={<div className="h-32 rounded-card bg-surface-2 p-3 text-xs font-medium text-muted-foreground">main · 1fr</div>}
						support={<div className="h-32 rounded-card bg-surface-2 p-3 text-xs font-medium text-muted-foreground">support · --pane-support</div>}
					/>
				</ShowcaseRow>
			</Showcase>
		</>
	);
}
