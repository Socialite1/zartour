import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import AppLayout from "@/components/AppLayout";
import QrScanner from "@/components/QrScanner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { QRCodeSVG } from "qrcode.react";
import { CheckCircle2, Coffee, Gift, MapPin, Navigation, QrCode, ReceiptText, ScanLine, Shirt, ShoppingBag, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { getPatronProgress } from "@/lib/patronChallenge";

interface LocationRow {
  id: string;
  name: string;
  qr_code_id: string;
  latitude: number | null;
  longitude: number | null;
}

interface ChallengeSite {
  location_id: string;
  sort_order: number;
  locations: LocationRow | null;
}

interface VendorRow {
  id: string;
  business_name: string;
  category: string;
  description: string | null;
  qr_code_id: string;
}

interface VendorPurchase {
  id: string;
  vendor_id: string;
  status: string;
  verification_method: string;
  purchase_date: string;
  submitted_at: string;
}

interface RewardClaim {
  id: string;
  reward_type: string;
  shirt_size: string | null;
  redemption_code: string;
  status: string;
  created_at: string;
}

type ProofMethod = "pin" | "receipt";
type RewardType = "cap" | "shirt" | "bag" | "cup";

const rewards: { key: RewardType; label: string; icon: typeof Gift }[] = [
  { key: "cap", label: "Cap", icon: Sparkles },
  { key: "shirt", label: "T-shirt", icon: Shirt },
  { key: "bag", label: "Bag", icon: ShoppingBag },
  { key: "cup", label: "Cup", icon: Coffee },
];

function parseScannedValue(value: string) {
  try {
    const url = new URL(value);
    return {
      vendorCode: url.searchParams.get("vendor"),
      locationCode: url.searchParams.get("qr"),
    };
  } catch {
    return { vendorCode: value.trim(), locationCode: value.trim() };
  }
}

export default function PatronChallenge() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [sites, setSites] = useState<ChallengeSite[]>([]);
  const [vendors, setVendors] = useState<VendorRow[]>([]);
  const [visits, setVisits] = useState<{ location_id: string }[]>([]);
  const [purchases, setPurchases] = useState<VendorPurchase[]>([]);
  const [claim, setClaim] = useState<RewardClaim | null>(null);
  const [loading, setLoading] = useState(true);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [selectedVendor, setSelectedVendor] = useState<VendorRow | null>(null);
  const [proofMethod, setProofMethod] = useState<ProofMethod>("pin");
  const [pin, setPin] = useState("");
  const [receipt, setReceipt] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [rewardType, setRewardType] = useState<RewardType | null>(null);
  const [shirtSize, setShirtSize] = useState("");

  const loadChallenge = async () => {
    if (!user) return;
    const [siteResult, vendorResult, visitResult, purchaseResult, claimResult] = await Promise.all([
      supabase.from("patron_challenge_sites").select("location_id,sort_order,locations(id,name,qr_code_id,latitude,longitude)").eq("is_active", true).order("sort_order"),
      supabase.from("patron_vendors").select("id,business_name,category,description,qr_code_id").eq("is_active", true).order("business_name"),
      supabase.from("patron_site_visits").select("location_id").eq("user_id", user.id),
      supabase.from("patron_vendor_purchases").select("id,vendor_id,status,verification_method,purchase_date,submitted_at").eq("user_id", user.id).order("submitted_at", { ascending: false }),
      supabase.from("patron_reward_claims").select("id,reward_type,shirt_size,redemption_code,status,created_at").eq("user_id", user.id).maybeSingle(),
    ]);
    setSites((siteResult.data ?? []) as unknown as ChallengeSite[]);
    setVendors((vendorResult.data ?? []) as VendorRow[]);
    setVisits((visitResult.data ?? []) as { location_id: string }[]);
    setPurchases((purchaseResult.data ?? []) as VendorPurchase[]);
    setClaim((claimResult.data ?? null) as RewardClaim | null);
    setLoading(false);
  };

  useEffect(() => {
    void loadChallenge();
  }, [user]);

  const vendorCode = searchParams.get("vendor");
  useEffect(() => {
    if (!vendorCode || vendors.length === 0) return;
    const vendor = vendors.find((item) => item.qr_code_id === vendorCode);
    if (vendor) {
      setSelectedVendor(vendor);
      setProofMethod("pin");
    } else {
      toast.error("This provider QR is not active in the challenge");
      setSearchParams({});
    }
  }, [vendorCode, vendors, setSearchParams]);

  const progress = useMemo(
    () => getPatronProgress(
      sites.flatMap((site) => site.locations ? [site.locations.id] : []),
      visits.map((visit) => visit.location_id),
      purchases.map((purchase) => ({ vendor_id: purchase.vendor_id, status: purchase.status })),
    ),
    [sites, visits, purchases],
  );

  const openMaps = (location: LocationRow) => {
    const destination = location.latitude !== null && location.longitude !== null
      ? `${location.latitude},${location.longitude}`
      : `${location.name}, Ga-Mphahlele, Limpopo`;
    window.open(`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}&travelmode=driving`, "_blank", "noopener,noreferrer");
  };

  const handleScan = (value: string) => {
    setScannerOpen(false);
    const parsed = parseScannedValue(value);
    const vendor = vendors.find((item) => item.qr_code_id === parsed.vendorCode);
    if (vendor) {
      setSelectedVendor(vendor);
      setProofMethod("pin");
      setSearchParams({ vendor: vendor.qr_code_id });
      return;
    }
    const site = sites.find((item) => item.locations?.qr_code_id === parsed.locationCode);
    if (site?.locations) {
      navigate(`/checkin?qr=${encodeURIComponent(site.locations.qr_code_id)}`);
      return;
    }
    toast.error("That QR code is not one of this challenge's sites or providers");
  };

  const submitPurchase = async () => {
    if (!user || !selectedVendor) return;
    if (proofMethod === "pin" && pin.length !== 4) {
      toast.error("Enter the provider's four-digit PIN");
      return;
    }
    if (proofMethod === "receipt" && !receipt) {
      toast.error("Choose a receipt photo first");
      return;
    }
    setSubmitting(true);
    let receiptPath: string | null = null;
    if (proofMethod === "receipt" && receipt) {
      const extension = receipt.type === "image/png" ? "png" : receipt.type === "image/webp" ? "webp" : "jpg";
      receiptPath = `${user.id}/${crypto.randomUUID()}.${extension}`;
      const { error: uploadError } = await supabase.storage.from("patron-receipts").upload(receiptPath, receipt, {
        cacheControl: "3600",
        contentType: receipt.type,
        upsert: false,
      });
      if (uploadError) {
        toast.error(uploadError.message.includes("size") ? "Receipt photo must be under 8 MB" : "Could not upload receipt photo");
        setSubmitting(false);
        return;
      }
    }

    const { data, error } = await supabase.rpc("submit_patron_vendor_purchase", {
      p_vendor_qr_code_id: selectedVendor.qr_code_id,
      p_method: proofMethod,
      p_pin: proofMethod === "pin" ? pin : null,
      p_receipt_path: receiptPath,
    });
    const result = data as { error?: string; status?: string } | null;
    if (error || result?.error) {
      if (receiptPath) await supabase.storage.from("patron-receipts").remove([receiptPath]);
      toast.error(result?.error ?? "Could not submit purchase proof");
    } else {
      toast.success(result?.status === "approved" ? "Purchase verified — checklist updated" : "Receipt photo received for review");
      setSelectedVendor(null);
      setSearchParams({});
      setPin("");
      setReceipt(null);
      await loadChallenge();
    }
    setSubmitting(false);
  };

  const createClaim = async () => {
    if (!rewardType) return;
    const { data, error } = await supabase.rpc("create_patron_reward_claim", {
      p_reward_type: rewardType,
      p_shirt_size: rewardType === "shirt" ? shirtSize : null,
    });
    const result = data as unknown as {
      claim_id?: string;
      reward_type?: string;
      shirt_size?: string | null;
      redemption_code?: string;
      status?: string;
      error?: string;
    } | null;
    if (error || result?.error) {
      toast.error(result?.error ?? "Could not issue pickup pass");
      return;
    }
    if (result?.redemption_code) {
      setClaim({
        id: result.claim_id ?? "issued-claim",
        reward_type: result.reward_type ?? rewardType,
        shirt_size: result.shirt_size ?? null,
        redemption_code: result.redemption_code,
        status: result.status ?? "ready",
        created_at: new Date().toISOString(),
      });
      toast.success("Your merchandise pickup pass is ready");
    }
  };

  const today = new Date().toISOString().slice(0, 10);

  if (loading) {
    return <AppLayout><div className="p-6 text-center text-sm text-muted-foreground">Loading your challenge…</div></AppLayout>;
  }

  return (
    <AppLayout>
      <div className="space-y-6 p-4 pb-8 animate-fade-in">
        <header className="rounded-md bg-primary p-5 text-primary-foreground">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-sm opacity-80">Ga-Mphahlele · Local partners</p>
              <h1 className="mt-1 font-display text-2xl font-bold">7 + 7 Patron Challenge</h1>
              <p className="mt-2 max-w-sm text-sm opacity-85">Seven local sites. Seven businesses. Choose Zartour merchandise when your passport is complete.</p>
            </div>
            <div className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary-foreground/15"><Gift className="size-6" /></div>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-3">
            <div className="rounded-md bg-primary-foreground/10 p-3">
              <p className="text-xs opacity-80">Sites scanned</p>
              <p className="font-display text-2xl font-bold">{progress.sitesVisited}<span className="text-sm font-medium opacity-70"> / 7</span></p>
            </div>
            <div className="rounded-md bg-primary-foreground/10 p-3">
              <p className="text-xs opacity-80">Purchases verified</p>
              <p className="font-display text-2xl font-bold">{progress.vendorsVerified}<span className="text-sm font-medium opacity-70"> / 7</span></p>
            </div>
          </div>
          <Button className="mt-4 w-full gap-2" variant="secondary" onClick={() => setScannerOpen(true)}>
            <ScanLine className="size-4" />Scan a site or provider QR
          </Button>
        </header>

        <section className="space-y-3">
          <div className="flex items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold">Seven sites</h2>
              <p className="text-sm text-muted-foreground">Visit each place and scan its Zartour QR.</p>
            </div>
            <span className="text-sm font-semibold text-primary">{progress.sitesVisited}/7</span>
          </div>
          {sites.length === 0 ? (
            <p className="border-t border-border py-4 text-sm text-muted-foreground">The participating sites are being set up.</p>
          ) : (
            <div className="divide-y border-y border-border">
              {sites.map((site) => {
                const location = site.locations;
                if (!location) return null;
                const visited = visits.some((visit) => visit.location_id === location.id);
                return (
                  <div key={location.id} className="flex items-center gap-3 py-3">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold">{visited ? <CheckCircle2 className="size-5 text-primary" /> : site.sort_order}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{location.name}</p>
                      <p className="text-xs text-muted-foreground">{visited ? "Visited" : "Not yet visited"}</p>
                    </div>
                    {location.latitude !== null && location.longitude !== null ? (
                      <Button variant="ghost" size="icon" aria-label={`Directions to ${location.name}`} title="Directions" onClick={() => openMaps(location)}><Navigation className="size-4" /></Button>
                    ) : (
                      <MapPin className="mr-2 size-4 text-muted-foreground" />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="space-y-3">
          <div className="flex items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold">Seven local businesses</h2>
              <p className="text-sm text-muted-foreground">Buy a product or service, then show proof.</p>
            </div>
            <span className="text-sm font-semibold text-primary">{progress.vendorsVerified}/7</span>
          </div>
          {vendors.length === 0 ? (
            <p className="border-y border-border py-4 text-sm text-muted-foreground">Participating businesses will appear here.</p>
          ) : (
            <div className="divide-y border-y border-border">
              {vendors.map((vendor) => {
                const vendorPurchases = purchases.filter((purchase) => purchase.vendor_id === vendor.id);
                const verified = vendorPurchases.some((purchase) => purchase.status === "approved");
                const submittedToday = vendorPurchases.find((purchase) => purchase.purchase_date === today);
                const pending = vendorPurchases.some((purchase) => purchase.status === "pending");
                const canSubmit = !verified && !submittedToday;
                return (
                  <div key={vendor.id} className="flex items-center gap-3 py-3">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary/15 text-secondary"><ShoppingBag className="size-4" /></span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{vendor.business_name}</p>
                      <p className="truncate text-xs text-muted-foreground">{vendor.category}{verified ? " · Verified" : pending ? " · Receipt under review" : ""}</p>
                    </div>
                    <Button size="sm" variant={verified ? "outline" : "default"} disabled={!canSubmit} onClick={() => { setSelectedVendor(vendor); setProofMethod("pin"); setSearchParams({ vendor: vendor.qr_code_id }); }}>
                      {verified ? "Done" : submittedToday ? "Submitted" : "Add purchase"}
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
          <p className="text-xs text-muted-foreground">Only distinct businesses with an approved PIN or receipt count toward the seven purchases.</p>
        </section>

        <section className="border-t border-border pt-5">
          <h2 className="font-display text-lg font-bold">Choose your merchandise</h2>
          {claim ? (
            <Card className="mt-3 border-primary/40">
              <CardContent className="flex flex-col items-center gap-3 p-5 text-center">
                <CheckCircle2 className="size-8 text-primary" />
                <p className="font-display text-lg font-bold capitalize">{claim.reward_type}{claim.shirt_size ? ` · ${claim.shirt_size}` : ""}</p>
                <p className="text-sm text-muted-foreground">Pickup pass · {claim.status === "ready" ? "Ready for collection" : "Collected"}</p>
                <div className="rounded bg-background p-3"><QRCodeSVG value={claim.redemption_code} size={200} level="H" includeMargin /></div>
                <code className="rounded bg-muted px-3 py-1.5 font-mono text-lg font-bold tracking-widest">{claim.redemption_code}</code>
              </CardContent>
            </Card>
          ) : progress.isEligible ? (
            <div className="mt-3 space-y-4">
              <div className="grid grid-cols-2 gap-2">
                {rewards.map((reward) => {
                  const Icon = reward.icon;
                  return (
                    <Button key={reward.key} variant={rewardType === reward.key ? "default" : "outline"} className="h-12 justify-start gap-2" onClick={() => setRewardType(reward.key)}>
                      <Icon className="size-4" />{reward.label}
                    </Button>
                  );
                })}
              </div>
              {rewardType === "shirt" && (
                <div className="space-y-2">
                  <Label>Shirt size</Label>
                  <div className="flex flex-wrap gap-2">
                    {["S", "M", "L", "XL", "XXL"].map((size) => (
                      <Button key={size} size="sm" variant={shirtSize === size ? "default" : "outline"} onClick={() => setShirtSize(size)}>{size}</Button>
                    ))}
                  </div>
                </div>
              )}
              <Button className="w-full gap-2" disabled={!rewardType || (rewardType === "shirt" && !shirtSize)} onClick={() => void createClaim()}>
                <Gift className="size-4" />Create pickup pass
              </Button>
            </div>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">Complete all seven site visits and seven verified business purchases to unlock a cap, T-shirt, bag, or cup.</p>
          )}
        </section>
      </div>

      <Dialog open={!!selectedVendor} onOpenChange={(open) => { if (!open) { setSelectedVendor(null); setPin(""); setReceipt(null); setSearchParams({}); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Purchase at {selectedVendor?.business_name}</DialogTitle>
          </DialogHeader>
          {selectedVendor && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2">
                <Button variant={proofMethod === "pin" ? "default" : "outline"} className="gap-2" onClick={() => setProofMethod("pin")}><QrCode className="size-4" />Provider PIN</Button>
                <Button variant={proofMethod === "receipt" ? "default" : "outline"} className="gap-2" onClick={() => setProofMethod("receipt")}><ReceiptText className="size-4" />Receipt photo</Button>
              </div>
              {proofMethod === "pin" ? (
                <div className="space-y-2">
                  <Label htmlFor="purchase-pin">Four-digit provider PIN</Label>
                  <Input id="purchase-pin" type="password" inputMode="numeric" autoComplete="off" value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, 4))} maxLength={4} />
                </div>
              ) : (
                <div className="space-y-2">
                  <Label htmlFor="purchase-receipt">Photo of your receipt</Label>
                  <Input id="purchase-receipt" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={(event) => setReceipt(event.target.files?.[0] ?? null)} />
                  <p className="text-xs text-muted-foreground">Receipt photos are reviewed before the purchase counts.</p>
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => { setSelectedVendor(null); setPin(""); setReceipt(null); setSearchParams({}); }}>Cancel</Button>
            <Button onClick={() => void submitPurchase()} disabled={submitting || (proofMethod === "pin" && pin.length !== 4) || (proofMethod === "receipt" && !receipt)}>
              {submitting ? "Submitting…" : proofMethod === "pin" ? "Verify purchase" : "Send receipt"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {scannerOpen && <QrScanner onScan={handleScan} onClose={() => setScannerOpen(false)} />}
    </AppLayout>
  );
}