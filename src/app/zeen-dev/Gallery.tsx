"use client";

import { useState } from "react";
import { Card, Chip, ChipCycle, Divider, Field, Glass, GhostButton, GlassButton, Hint, IconButton, Input, Label, MoneyInput, MonoLabel, Pill, Popover, PopoverContent, PopoverItem, PopoverTrigger, PrimaryButton, Segmented, Select, StepForm, StepSection, Stepper, Tabs, TabPanel, Textarea, Toggle, ToggleRow, ZIcon, useStepForm, useTabsId, type ChipItem, type StepDef } from "@/components/zeen";

const STEPS: StepDef[] = [
  { id: "package", title: "Package", complete: true },
  { id: "travellers", title: "Travellers", complete: true },
  { id: "price", title: "Group price", complete: true },
  { id: "dates", title: "Dates", complete: true },
  { id: "included", title: "Included", complete: true },
  { id: "review", title: "Review", complete: false },
];

const TRIP_CHIPS: ChipItem[] = [
  { id: "flights", label: "Return flights", state: "included" },
  { id: "insurance", label: "Travel insurance", state: "excluded" },
  { id: "tax", label: "Tourist tax", state: "unset" },
];
const PACKAGE_CHIPS: ChipItem[] = [
  { id: "flights", label: "Return flights", state: "included" },
  { id: "breakfast", label: "Breakfast", state: "unset" },
];

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-10">
      <MonoLabel className="mb-4">{title}</MonoLabel>
      {children}
    </section>
  );
}

export function Gallery() {
  const [on, setOn] = useState(true);
  const [off, setOff] = useState(false);
  const [row, setRow] = useState(true);
  const [seg, setSeg] = useState<"any" | "specific">("any");
  const [adults, setAdults] = useState(2);
  const [children, setChildren] = useState(0);
  const [trip, setTrip] = useState(TRIP_CHIPS);
  const [pack, setPack] = useState(PACKAGE_CHIPS);
  const [tab, setTab] = useState("trips");
  const [room, setRoom] = useState<string | null>(null);
  const tabsId = useTabsId();
  const form = useStepForm(STEPS, 2);

  return (
    <div className="min-h-screen bg-void p-10 font-sans leading-[normal] text-frost">
      <h1 className="mb-8 text-[38px] font-semibold leading-[1.05] tracking-[-0.035em]">Zeen travel foundation</h1>

      <Block title="Buttons">
        <div className="flex flex-wrap items-center gap-3">
          <PrimaryButton data-zt="primary">
            <ZIcon name="check" size={16} strokeWidth={2.4} />
            Publish package
          </PrimaryButton>
          <PrimaryButton disabled>Disabled</PrimaryButton>
          <GlassButton data-zt="glass-btn">Cancel</GlassButton>
          <GhostButton data-zt="ghost">
            <ZIcon name="plus" size={15} />
            Add another
          </GhostButton>
          <IconButton aria-label="Add" data-zt="icon-btn">
            <ZIcon name="plus" size={16} />
          </IconButton>
          <IconButton aria-label="Send quote" size="lg" data-zt="icon-btn-lg">
            <ZIcon name="arrow" size={16} />
          </IconButton>
        </div>
      </Block>

      <Block title="Surfaces and labels">
        <div className="flex flex-wrap items-start gap-6">
          <Card className="w-[260px] p-5" data-zt="card">
            Card
          </Card>
          <Glass className="w-[260px] rounded-[14px] p-5" data-zt="glass">
            Glass
          </Glass>
          <div className="w-[260px]">
            <Label data-zt="label">Package name</Label>
            <Hint data-zt="hint">Zeen uses this to describe the package.</Hint>
            <MonoLabel className="mt-4" data-zt="mono-label">
              AI replies · this month
            </MonoLabel>
            <Divider className="mt-4" />
          </div>
        </div>
      </Block>

      <Block title="Pills">
        <div className="flex flex-wrap items-center gap-3">
          <Pill color="#3DDC97" dot data-zt="pill-mint">
            Live
          </Pill>
          <Pill color="#FF9BB0" dot data-zt="pill-ember">
            3 not
          </Pill>
          <Pill color="#5CC8FF" dot data-zt="pill-cyan">
            4 travellers
          </Pill>
          <Pill color="#FFD27A">Needs you</Pill>
          <Pill color="#C7B0FF">Qualified</Pill>
          <span className="rounded-[10px] bg-[#6A2E7A] p-2">
            <Pill variant="onImage" data-zt="pill-on-image">
              Family
            </Pill>
          </span>
        </div>
      </Block>

      <Block title="Fields">
        <div className="grid max-w-[760px] grid-cols-2 gap-[14px]">
          <Field label="Package name">{(id) => <Input id={id} defaultValue="Orlando Family Fun" data-zt="input" />}</Field>
          <Field label="Based on trip" hint="Or build a custom package without a trip.">
            {(id) => (
              <Select
                id={id}
                value={room}
                onChange={setRoom}
                placeholder="Choose a trip"
                options={[
                  { value: "orlando", label: "Orlando Parks · 10 nights" },
                  { value: "bali", label: "Bali Escape · 7 nights", hint: "From £1,190" },
                  { value: "maldives", label: "Maldives · 7 nights" },
                ]}
                data-zt="select"
              />
            )}
          </Field>
          <Field label="Description" className="col-span-2">
            {(id) => <Textarea id={id} defaultValue="Ten nights for a family of four." data-zt="textarea" />}
          </Field>
          <Field label="Each extra adult">{(id) => <MoneyInput id={id} defaultValue="1,300" data-zt="money" />}</Field>
          <Field label="Total for 2 adults, 2 children" hint="Includes flights, hotel, tickets and car hire.">
            {(id) => <MoneyInput id={id} size="lg" defaultValue="4,380" data-zt="money-lg" />}
          </Field>
        </div>
      </Block>

      <Block title="Switches, segmented, steppers">
        <div className="flex flex-wrap items-start gap-10">
          <div className="flex items-center gap-4">
            <Toggle checked={on} onChange={setOn} aria-label="On" data-zt="toggle-on" />
            <Toggle checked={off} onChange={setOff} aria-label="Off" data-zt="toggle-off" />
            <Toggle checked={on} onChange={setOn} box="content" aria-label="Form on" data-zt="toggle-content" />
          </div>
          <div className="w-[420px]">
            <ToggleRow title="Let Zeen adjust the price for extra people" description="Uses the prices below, then tells the team to confirm" checked={row} onChange={setRow} />
          </div>
          <Segmented
            aria-label="Dates"
            value={seg}
            onChange={setSeg}
            options={[
              { value: "any", label: "Any date in the window" },
              { value: "specific", label: "Specific dates" },
            ]}
          />
          <div className="flex flex-col gap-3">
            <Stepper value={adults} onChange={setAdults} min={1} max={9} label="adults" />
            <Stepper value={children} onChange={setChildren} label="children" />
          </div>
        </div>
      </Block>

      <Block title="Chips">
        <ChipCycle items={trip} onChange={(id, state) => setTrip((all) => all.map((c) => (c.id === id ? { ...c, state } : c)))} className="mb-4" />
        <ChipCycle size="package" items={pack} onChange={(id, state) => setPack((all) => all.map((c) => (c.id === id ? { ...c, state } : c)))} />
        <div className="hidden">
          <Chip label="static" state="included" />
        </div>
      </Block>

      <Block title="Tabs and popover">
        <Tabs
          idBase={tabsId}
          aria-label="Knowledge base"
          value={tab}
          onChange={setTab}
          tabs={[
            { id: "trips", label: "Trips", count: 48, icon: <ZIcon name="plus" size={15} /> },
            { id: "packages", label: "Packages", count: 5, icon: <ZIcon name="plus" size={15} /> },
            { id: "faqs", label: "FAQs & policies", count: 11, icon: <ZIcon name="plus" size={15} /> },
          ]}
        />
        <TabPanel idBase={tabsId} id={tab} className="mt-4 text-mist">
          Panel for {tab}
        </TabPanel>
        <div className="mt-6">
          <Popover>
            <PopoverTrigger asChild>
              <GlassButton>Open menu</GlassButton>
            </PopoverTrigger>
            <PopoverContent className="w-[220px]">
              <PopoverItem>Edit</PopoverItem>
              <PopoverItem>Duplicate</PopoverItem>
              <PopoverItem className="text-ember-text">Delete</PopoverItem>
            </PopoverContent>
          </Popover>
        </div>
      </Block>

      <Block title="Step form">
        <div className="max-w-[920px]">
          <StepForm steps={STEPS} current={form.current} onStepChange={form.go} idBase="gallery" finalLabel="Publish package" onFinal={() => undefined} minHeightClass="min-h-[420px]">
            <StepSection title={STEPS[form.current]!.title} description="A short line under the title." aside={<Pill color="#5CC8FF" dot>4 travellers</Pill>}>
              <p className="mt-4 text-mist">Step content goes here.</p>
            </StepSection>
          </StepForm>
        </div>
      </Block>
    </div>
  );
}
