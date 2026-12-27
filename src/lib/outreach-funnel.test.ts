import { describe, expect, it } from "vitest";
import { agenciesToFollowUp, funnelByMarket, isOwnVisit, isPersonAction, linkedinPosts, marketLabel, type FunnelContact, type FunnelHit } from "./outreach-funnel";

const d = (s: string) => new Date(s);
const contacts: FunnelContact[] = [
  { code: "aaaaaaa1", name: "Crescent Tours", market: "au", status: "delivered", emailedAt: d("2026-11-12"), repliedAt: null, suppressed: false },
  { code: "aaaaaaa2", name: "Lakemba Travel", market: "au", status: "bounced", emailedAt: d("2026-11-12"), repliedAt: null, suppressed: false },
  { code: "bbbbbbb1", name: "Medina Tours", market: "uk", status: "delivered", emailedAt: d("2026-11-13"), repliedAt: d("2026-11-15"), suppressed: true },
  { code: "bbbbbbb2", name: "Not yet emailed", market: "uk", status: "queued", emailedAt: null, repliedAt: null, suppressed: false },
];
const hit = (o: Partial<FunnelHit> & { kind: string }): FunnelHit => ({ target: null, contact: null, utmCampaign: null, createdAt: d("2026-11-17T10:00:00Z"), ...o });
const hits: FunnelHit[] = [
  hit({ kind: "view", contact: "aaaaaaa1", utmCampaign: "umrah-au" }),
  hit({ kind: "view", utmCampaign: "umrah-au" }), // anonymous, from the first batch (no agency code)
  hit({ kind: "engage", target: "scroll:90", contact: "aaaaaaa1", utmCampaign: "umrah-au" }),
  hit({ kind: "engage", target: "play", contact: "aaaaaaa1", utmCampaign: "umrah-au", createdAt: d("2026-11-17T10:05:00Z") }),
  hit({ kind: "checkout", target: "ch_1", contact: "aaaaaaa1", utmCampaign: "umrah-au" }),
  hit({ kind: "view", contact: "bbbbbbb1" }), // no campaign tag: the market comes from the agency
  hit({ kind: "view", utmCampaign: "other-campaign" }), // not an outreach market: ignored
  hit({ kind: "view", contact: "aaaaaaa1", utmCampaign: "umrah-au-followup1" }), // a follow-up campaign still counts for its market
];

describe("funnelByMarket", () => {
  const rows = funnelByMarket(contacts, hits);
  const au = rows.find((r) => r.market === "au")!;
  const uk = rows.find((r) => r.market === "uk")!;
  it("counts the email side per market", () => {
    expect(au).toMatchObject({ agencies: 2, emailed: 2, delivered: 1, bounced: 1, replied: 0 });
    expect(uk).toMatchObject({ agencies: 2, emailed: 1, delivered: 1, replied: 1 });
  });
  it("counts the website side per market, naming agencies where the link had a code", () => {
    expect(au).toMatchObject({ views: 3, openedAgencies: 1, engagedAgencies: 1, checkoutClicks: 1, startClicks: 0 });
    expect(uk).toMatchObject({ views: 1, openedAgencies: 1, engagedAgencies: 0 });
  });
  it("puts markets in a fixed order", () => {
    expect(rows.map((r) => r.market)).toEqual(["uk", "au"]);
  });
});

describe("agenciesToFollowUp", () => {
  it("ranks a checkout click above reading, and lists what each agency did", () => {
    const list = agenciesToFollowUp(contacts, hits);
    expect(list.map((a) => a.name)).toEqual(["Crescent Tours", "Medina Tours"]);
    expect(list[0]).toMatchObject({ code: "aaaaaaa1", replied: false });
    expect(list[0]!.did).toEqual(expect.arrayContaining(["Clicked checkout", "Played the chat demo", "Scrolled to the end"]));
    expect(list[1]).toMatchObject({ did: ["Opened the page only"], replied: true, suppressed: true });
  });
});

describe("Zeen links", () => {
  const c = { code: "abc12345", name: "Beyond Tourism", market: "zeen-uk", status: "delivered", emailedAt: new Date(), repliedAt: null, suppressed: false };
  const hit = { kind: "checkout", target: "ch_Sgy6U8USfnNyDo7", contact: c.code, utmCampaign: "zeen-uk", createdAt: new Date() };
  it("count under their own market and name the pay button", () => {
    expect(funnelByMarket([c], [hit])[0]).toMatchObject({ market: "zeen-uk", checkoutClicks: 1 });
    expect(agenciesToFollowUp([c], [hit])[0]!.did).toEqual(["Clicked checkout: Zeen Starter yearly"]);
  });
});

describe("linkedinPosts", () => {
  it("counts each LinkedIn post separately and ignores other campaigns", () => {
    const rows = linkedinPosts([
      hit({ kind: "view", utmCampaign: "linkedin-leads" }),
      hit({ kind: "view", utmCampaign: "linkedin-leads" }),
      hit({ kind: "engage", target: "play", utmCampaign: "linkedin-leads" }),
      hit({ kind: "view", utmCampaign: "linkedin-inbox", createdAt: d("2026-11-18T10:00:00Z") }),
      hit({ kind: "view", utmCampaign: "zeen-uk" }),
    ]);
    expect(rows.map((r) => [r.post, r.views, r.engaged])).toEqual([["inbox", 1, 0], ["leads", 2, 1]]);
  });
});

describe("numbers the owner can trust", () => {
  it("leaves out the owner's own visits and our test links, and keeps visits with nothing known", () => {
    expect([{ country: "TN", utmCampaign: "zeen-uk" }, { country: "NL", utmCampaign: "zeen-test" }, { country: "GB", utmCampaign: "zeen-uk" }, { country: null, utmCampaign: null }].map(isOwnVisit)).toEqual([true, true, false, false]);
  });
  it("does not take a scroll for a person, and lists real people first", () => {
    expect(isPersonAction({ kind: "engage", target: "scroll:90" })).toBe(false);
    expect(isPersonAction({ kind: "engage", target: "time:60" })).toBe(true);
    const scroll = [25, 50, 75, 90].map((n) => hit({ kind: "engage", target: `scroll:${n}`, contact: "aaaaaaa1", utmCampaign: "umrah-au" }));
    const list = agenciesToFollowUp(contacts, [...scroll, hit({ kind: "engage", target: "faq", contact: "bbbbbbb1" })]);
    expect(list.map((a) => [a.name, a.person])).toEqual([["Medina Tours", true], ["Crescent Tours", false]]);
    expect(funnelByMarket(contacts, scroll).find((r) => r.market === "au")).toMatchObject({ engagedAgencies: 0 });
  });
  it("counts an email planned for later as scheduled, not sent", () => {
    const now = d("2026-12-27");
    const [row] = funnelByMarket([{ ...contacts[0]!, market: "zeen-us", status: "queued", emailedAt: d("2027-01-05") }], [], now);
    expect(row).toMatchObject({ emailed: 0, scheduled: 1 });
    expect([row!.market, "uk"].map(marketLabel)).toEqual(["Zeen, US", "Umrah, UK"]);
  });
});
