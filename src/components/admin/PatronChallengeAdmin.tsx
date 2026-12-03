import { FormEvent, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import QrScanner from "@/components/QrScanner";
import { QRCodeSVG } from "qrcode.react";
import { Check, Download, Gift, MapPin, PackageCheck, Printer, QrCode, ReceiptText, Store, X } from "lucide-react";
import { toast } from "sonner";

interface LocationRow {
  id: string;
  name: string;
  qr_code_id: string;
}

interface VendorRow {
  id: string;
  business_name: string;
  category: string;
  description: string | null;
  qr_code_id: string;
  is_active: boolean;
}

interface PurchaseRow {
  id: string;
  user_id: string;
  vendor_id: string;
  verification_method: string;
  receipt_path: string | null;
  status: string;
  submitted_at: string;
  patron_vendors: { business_name: string } | null;
}

interface ClaimRow {
  id: string;
  reward_type: string;
  shirt_size: string | null;
  redemption_code: string;
  status: string;
  created_at: string;
}

function qrImageDownload(svgId: string, fileName: string) {
  const svg = document.getElementById(svgId);
  if (!svg) return;
  const svgData = new XMLSerializer().serializeToString(svg);
  const image = new Image();
  image.onload = () => {
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 640;
    const context = canvas.getContext("2d");
    context?.drawImage(image, 0, 0, 640, 640);
    const link = document.createElement("a");
    link.download = fileName;
    link.href = canvas.toDataURL("image/png");
    link.click();
  };
  image.src = `data:image/svg+xml;base64,${btoa(svgData)}`;
}

function scannedCode(value: string) {
  try {
    const url = new URL(value);
    return url.searchParams.get("claim") ?? url.searchParams.get("code") ?? value;
  } catch {
    return value.trim();
  }
}

export default function PatronChallengeAdmin() {
  const [locations, setLocations] = useState<LocationRow[]>([]);
  const [selectedSiteIds, setSelectedSiteIds] = useState<string[]>([]);
  const [vendors, setVendors] = useState<VendorRow[]>([]);
  const [purchases, setPurchases] = useState<PurchaseRow[]>([]);
  const [claims, setClaims] = useState<ClaimRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingSites, setSavingSites] = useState(false);
  const [businessName, setBusinessName] = useState("");
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [pinVendor, setPinVendor] = useState<VendorRow | null>(null);
  const [pin, setPin] = useState("");
  const [pinSaving, setPinSaving] = useState(false);
  const [qrVendor, setQrVendor] = useState<VendorRow | null>(null);
  const [redemptionCode, setRedemptionCode] = useState("");
  const [scannerOpen, setScannerOpen] = useState(false);

  const loadData = async () => {
    const [locationResult, siteResult, vendorResult, purchaseResult, claimResult] = await Promise.all([
      supabase.from("locations").select("id,name,qr_code_id").order("name"),
      supabase.from("patron_challenge_sites").select("location_id,sort_order").eq("is_active", true).order("sort_order"),
      supabase.from("patron_vendors").select("id,business_name,category,description,qr_code_id,is_active").order("business_name"),
      supabase.from("patron_vendor_purchases").select("id,user_id,vendor_id,verification_method,receipt_path,status,submitted_at,patron_vendors(business_name)").order("submitted_at", { ascending: false }).limit(100),
      supabase.from("patron_reward_claims").select("id,reward_type,shirt_size,redemption_code,status,created_at").order("created_at", { ascending: false }).limit(100),
    ]);

    setLocations((locationResult.data ?? []) as LocationRow[]);
    setSelectedSiteIds((siteResult.data ?? []).map((site) => site.location_id));
    setVendors((vendorResult.data ?? []) as VendorRow[]);
    setPurchases((purchaseResult.data ?? []) as unknown as PurchaseRow[]);
    setClaims((claimResult.data ?? []) as ClaimRow[]);
    setLoading(false);
  };

  useEffect(() => {
    void loadData();
  }, []);

  const toggleSite = (locationId: string) => {
    setSelectedSiteIds((current) => {
      if (current.includes(locationId)) return current.filter((id) => id !== locationId);
      if (current.length >= 7) {
        toast.error("Choose no more than seven sites");
        return current;
      }
      return [...current, locationId];
    });
  };

  const saveSites = async () => {
    setSavingSites(true);
    const { data, error } = await supabase.rpc("configure_patron_challenge_sites", {
      p_location_ids: selectedSiteIds,
    });
    const result = data as { error?: string; ready?: boolean } | null;
    if (error || result?.error) {
      toast.error(result?.error ?? "Could not save participating sites");
    } else {
      toast.success(result?.ready ? "Seven challenge sites are live" : "Site selection saved");
      await loadData();
    }
    setSavingSites(false);
  };

  const createVendor = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!businessName.trim() || !category.trim()) {
      toast.error("Business name and category are required");
      return;
    }
    const { error } = await supabase.from("patron_vendors").insert({
      business_name: businessName.trim(),
      category: category.trim(),
      description: description.trim() || null,
      is_active: true,
    });
    if (error) {
      toast.error("Could not add this business");
      return;
    }
    setBusinessName("");
    setCategory("");
    setDescription("");
    toast.success("Business added");
    await loadData();
  };

  const savePin = async () => {
    if (!pinVendor) return;
    setPinSaving(true);
    const { data, error } = await supabase.rpc("set_patron_vendor_pin", {
      p_vendor_id: pinVendor.id,
      p_pin: pin,
    });
    const result = data as { error?: string } | null;
    if (error || result?.error) {
      toast.error(result?.error ?? "Could not save PIN");
    } else {
      toast.success("Provider PIN saved");
      setPinVendor(null);
      setPin("");
    }
    setPinSaving(false);
  };

  const toggleVendor = async (vendor: VendorRow) => {
    const { error } = await supabase.from("patron_vendors").update({ is_active: !vendor.is_active }).eq("id", vendor.id);
    if (error) {
      toast.error("Could not update business status");
      return;
    }
    await loadData();
  };

  const reviewReceipt = async (purchase: PurchaseRow, decision: "approved" | "rejected") => {
    const { data, error } = await supabase.rpc("review_patron_vendor_purchase", {
      p_purchase_id: purchase.id,
      p_decision: decision,
    });
    const result = data as { error?: string } | null;
    if (error || result?.error) {
      toast.error(result?.error ?? "Could not review receipt");
      return;
    }
    toast.success(decision === "approved" ? "Receipt approved" : "Receipt declined");
    await loadData();
  };

  const openReceipt = async (path: string | null) => {
    if (!path) return;
    const { data, error } = await supabase.storage.from("patron-receipts").createSignedUrl(path, 300);
    if (error || !data?.signedUrl) {
      toast.error("Receipt photo could not be opened");
      return;
    }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  };

  const redeem = async () => {
    if (!redemptionCode.trim()) return;
    const { data, error } = await supabase.rpc("redeem_patron_reward", {
      p_redemption_code: redemptionCode.trim(),
    });
    const result = data as { error?: string; reward_type?: string } | null;
    if (error || result?.error) {
      toast.error(result?.error ?? "Could not redeem pickup code");
      return;
    }
    toast.success(`Marked ${result?.reward_type ?? "reward"} as collected`);
    setRedemptionCode("");
    await loadData();
  };

  if (loading) return <p className="py-10 text-center text-sm text-muted-foreground">Loading challenge setup…</p>;

  const activeSites = selectedSiteIds.length;
  const pendingReceipts = purchases.filter((purchase) => purchase.status === "pending" && purchase.verification_method === "receipt");
  const readyClaims = claims.filter((claim) => claim.status === "ready").length;
  const collectedClaims = claims.filter((claim) => claim.status === "collected").length;

  return (
    <div className="space-y-6">
      <section className="grid grid-cols-2 gap-3">
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Sites selected</p><p className="mt-1 font-display text-2xl font-bold">{activeSites}/7</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Participating businesses</p><p className="mt-1 font-display text-2xl font-bold">{vendors.filter((vendor) => vendor.is_active).length}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Receipt photos to review</p><p className="mt-1 font-display text-2xl font-bold">{pendingReceipts.length}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Rewards ready / collected</p><p className="mt-1 font-display text-2xl font-bold">{readyClaims} / {collectedClaims}</p></CardContent></Card>
      </section>

      <section className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold">Seven challenge sites</h2>
            <p className="text-sm text-muted-foreground">Choose the locations whose existing QR check-ins count.</p>
          </div>
          <Button size="sm" onClick={saveSites} disabled={savingSites} className="shrink-0">
            {savingSites ? "Saving…" : "Save sites"}
          </Button>
        </div>
        <div className="divide-y rounded-md border border-border">
          {locations.map((location) => {
            const selected = selectedSiteIds.includes(location.id);
            return (
              <button
                key={location.id}
                type="button"
                onClick={() => toggleSite(location.id)}
                aria-pressed={selected}
                className="flex w-full items-center gap-3 p-3 text-left transition-colors hover:bg-muted/50"
              >
                <span className={`flex size-5 shrink-0 items-center justify-center rounded border ${selected ? "border-primary bg-primary text-primary-foreground" : "border-input"}`}>
                  {selected && <Check className="size-3.5" />}
                </span>
                <MapPin className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{location.name}</span>
                {selected && <span className="text-xs text-primary">{selectedSiteIds.indexOf(location.id) + 1}</span>}
              </button>
            );
          })}
          {locations.length === 0 && <p className="p-4 text-sm text-muted-foreground">Create locations first to add them to the checklist.</p>}
        </div>
        <p className="text-xs text-muted-foreground">Existing check-ins at selected sites are included automatically.</p>
      </section>

      <section className="space-y-4 border-t border-border pt-5">
        <div>
          <h2 className="font-display text-lg font-bold">Participating businesses</h2>
          <p className="text-sm text-muted-foreground">Each business gets its own QR standee and private four-digit PIN.</p>
        </div>
        <form onSubmit={createVendor} className="space-y-3 rounded-md border border-border p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="patron-business-name">Business name</Label><Input id="patron-business-name" value={businessName} onChange={(event) => setBusinessName(event.target.value)} maxLength={100} required /></div>
            <div className="space-y-1.5"><Label htmlFor="patron-business-category">Category</Label><Input id="patron-business-category" value={category} onChange={(event) => setCategory(event.target.value)} placeholder="Crafts, food, services…" maxLength={60} required /></div>
          </div>
          <div className="space-y-1.5"><Label htmlFor="patron-business-description">Description</Label><Textarea id="patron-business-description" value={description} onChange={(event) => setDescription(event.target.value)} rows={2} maxLength={300} /></div>
          <Button type="submit" size="sm" className="gap-2"><Store className="size-4" />Add business</Button>
        </form>

        <div className="divide-y rounded-md border border-border">
          {vendors.map((vendor) => (
            <div key={vendor.id} className="flex flex-wrap items-center gap-3 p-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{vendor.business_name}</p>
                <p className="text-xs text-muted-foreground">{vendor.category}{vendor.is_active ? " · Active" : " · Paused"}</p>
              </div>
              <Button variant="outline" size="icon" aria-label={`Show QR for ${vendor.business_name}`} title="Show QR standee" onClick={() => setQrVendor(vendor)}><QrCode className="size-4" /></Button>
              <Button variant="outline" size="sm" onClick={() => { setPinVendor(vendor); setPin(""); }}>Set PIN</Button>
              <Button variant={vendor.is_active ? "ghost" : "outline"} size="sm" onClick={() => void toggleVendor(vendor)}>{vendor.is_active ? "Pause" : "Activate"}</Button>
            </div>
          ))}
          {vendors.length === 0 && <p className="p-4 text-sm text-muted-foreground">Add the first participating business above.</p>}
        </div>
      </section>

      <section className="space-y-3 border-t border-border pt-5">
        <div className="flex items-center gap-2">
          <ReceiptText className="size-5 text-primary" />
          <h2 className="font-display text-lg font-bold">Receipt photo review</h2>
        </div>
        {pendingReceipts.length === 0 ? (
          <p className="text-sm text-muted-foreground">No receipt photos are waiting for review.</p>
        ) : (
          <div className="space-y-2">
            {pendingReceipts.map((purchase) => (
              <Card key={purchase.id}>
                <CardContent className="flex flex-wrap items-center gap-3 p-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{purchase.patron_vendors?.business_name ?? "Business"}</p>
                    <p className="text-xs text-muted-foreground">Visitor {purchase.user_id.slice(0, 8)} · {new Date(purchase.submitted_at).toLocaleDateString()}</p>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => void openReceipt(purchase.receipt_path)}>View photo</Button>
                  <Button size="icon" variant="outline" aria-label="Approve receipt" title="Approve receipt" onClick={() => void reviewReceipt(purchase, "approved")}><Check className="size-4" /></Button>
                  <Button size="icon" variant="outline" aria-label="Decline receipt" title="Decline receipt" onClick={() => void reviewReceipt(purchase, "rejected")}><X className="size-4" /></Button>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3 border-t border-border pt-5">
        <div className="flex items-center gap-2">
          <PackageCheck className="size-5 text-primary" />
          <h2 className="font-display text-lg font-bold">Merchandise pickup</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <Input aria-label="Pickup code" className="max-w-xs" value={redemptionCode} onChange={(event) => setRedemptionCode(event.target.value)} placeholder="Enter pickup code" />
          <Button variant="outline" onClick={() => setScannerOpen(true)} className="gap-2"><QrCode className="size-4" />Scan pass</Button>
          <Button onClick={() => void redeem()} disabled={!redemptionCode.trim()}>Mark collected</Button>
        </div>
        {claims.length > 0 && (
          <div className="divide-y rounded-md border border-border">
            {claims.slice(0, 12).map((claim) => (
              <div key={claim.id} className="flex items-center gap-3 p-3 text-sm">
                <Gift className="size-4 text-secondary" />
                <span className="min-w-0 flex-1 truncate capitalize">{claim.reward_type}{claim.shirt_size ? ` · ${claim.shirt_size}` : ""}</span>
                <code className="text-xs">{claim.redemption_code}</code>
                <span className="text-xs text-muted-foreground">{claim.status === "ready" ? "Ready" : "Collected"}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <Dialog open={!!pinVendor} onOpenChange={(open) => !open && setPinVendor(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Provider PIN · {pinVendor?.business_name}</DialogTitle></DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="patron-vendor-pin">Four-digit PIN</Label>
            <Input id="patron-vendor-pin" value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" autoComplete="off" type="password" maxLength={4} />
            <p className="text-xs text-muted-foreground">Keep this PIN with the provider. It is not printed on the public QR standee.</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPinVendor(null)}>Cancel</Button>
            <Button onClick={() => void savePin()} disabled={pin.length !== 4 || pinSaving}>{pinSaving ? "Saving…" : "Save PIN"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!qrVendor} onOpenChange={(open) => !open && setQrVendor(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle className="text-center">{qrVendor?.business_name}</DialogTitle></DialogHeader>
          {qrVendor && (
            <div className="patron-print flex flex-col items-center gap-4 rounded-md border border-border bg-background p-5 text-center">
              <p className="font-display text-xl font-bold">Zartour Partner</p>
              <p className="text-sm">Scan after a purchase at</p>
              <p className="font-display text-lg font-semibold">{qrVendor.business_name}</p>
              <div className="rounded bg-background p-3">
                <QRCodeSVG id="patron-vendor-qr" value={`${window.location.origin}/patron-challenge?vendor=${encodeURIComponent(qrVendor.qr_code_id)}`} size={240} level="H" includeMargin />
              </div>
              <p className="max-w-xs text-xs text-muted-foreground">Ask the provider for the purchase PIN or submit a receipt photo.</p>
              <code className="break-all text-[10px] text-muted-foreground">{`${window.location.origin}/patron-challenge?vendor=${qrVendor.qr_code_id}`}</code>
            </div>
          )}
          <DialogFooter className="sm:justify-center">
            <Button variant="outline" onClick={() => qrImageDownload("patron-vendor-qr", `zartour-${qrVendor?.business_name.replace(/\W+/g, "-").toLowerCase() ?? "partner"}-qr.png`)} className="gap-2"><Download className="size-4" />Download QR</Button>
            <Button onClick={() => window.print()} className="gap-2"><Printer className="size-4" />Print standee</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {scannerOpen && <QrScanner onScan={(value) => { setRedemptionCode(scannedCode(value)); setScannerOpen(false); }} onClose={() => setScannerOpen(false)} />}
    </div>
  );
}