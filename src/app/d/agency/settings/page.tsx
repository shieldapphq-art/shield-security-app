"use client";

import { useState, useEffect } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Agency } from "@/types/database";
import { ThemeToggle } from "@/components/settings/ThemeToggle";
import { InsuranceVerification } from "@/components/verification/InsuranceVerification";
import { DemoExportButtons } from "@/components/exports/ExportButtons";

export default function AgencySettingsPage() {
  const [activeTab, setActiveTab] = useState<'general' | 'insurance' | 'exports'>('general');
  const [agency, setAgency] = useState<Agency | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [formData, setFormData] = useState({
    name: "",
    description: "",
    default_commission_rate: "",
    city: "",
    postcode: "",
    is_rural: false,
    is_critical: false,
  });
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    loadAgency();
  }, []);

  const loadAgency = async () => {
    setIsLoading(true);
    try {
      const supabase = createClient();
      
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const { data: agencyData } = await supabase
        .from("agencies")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle();

      if (agencyData) {
        setAgency(agencyData);
        setFormData({
          name: agencyData.name || "",
          description: agencyData.description || "",
          default_commission_rate:
            agencyData.default_commission_rate != null
              ? String(agencyData.default_commission_rate)
              : "",
          city: agencyData.city || "",
          postcode: agencyData.postcode || "",
          is_rural: agencyData.is_rural === true,
          is_critical: agencyData.is_critical === true,
        });
      }
    } catch (error) {
      console.error("Error loading agency:", error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agency) return;

    setIsSaving(true);
    setSuccess(false);

    try {
      const supabase = createClient();

      const updatePayload: Record<string, unknown> = {
        name: formData.name,
        description: formData.description || null,
        default_commission_rate: formData.default_commission_rate
          ? parseFloat(formData.default_commission_rate)
          : null,
        city: formData.city || null,
        postcode: formData.postcode || null,
        is_rural: formData.is_rural,
        is_critical: formData.is_critical,
      };

      let { error } = await supabase
        .from("agencies")
        .update(updatePayload)
        .eq("id", agency.id);

      // Pre-migration environments: retry without cover preference columns.
      if (error && /is_rural|is_critical|column/i.test(error.message)) {
        const { is_rural: _r, is_critical: _c, ...fallback } = updatePayload;
        ({ error } = await supabase
          .from("agencies")
          .update(fallback)
          .eq("id", agency.id));
      }

      if (error) throw error;

      setSuccess(true);
      setTimeout(() => setSuccess(false), 3000);
    } catch (error) {
      console.error("Error saving:", error);
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-shield-500 border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="px-4 py-6 sm:px-6">
      {/* Header */}
      <div className="mb-8">
        <h1 className="font-display text-2xl font-semibold text-white">Agency Settings</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Manage your agency profile and preferences
        </p>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 mb-6 overflow-x-auto pb-2">
        {[
          { id: 'general', label: 'General' },
          { id: 'insurance', label: 'Insurance' },
          { id: 'exports', label: 'Export Reports' },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as typeof activeTab)}
            className={`px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition ${
              activeTab === tab.id
                ? 'bg-shield-500 text-white'
                : 'bg-white/5 text-zinc-400 hover:text-white hover:bg-white/10'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Insurance Tab */}
      {activeTab === 'insurance' && (
        <div className="mx-auto max-w-2xl">
          <InsuranceVerification userType="agency" />
        </div>
      )}

      {/* Exports Tab */}
      {activeTab === 'exports' && (
        <div className="mx-auto max-w-2xl space-y-6">
          <div className="glass rounded-xl p-6">
            <h3 className="text-lg font-semibold text-white mb-2">Export Your Data</h3>
            <p className="text-sm text-zinc-400 mb-6">
              Generate PDF invoices for clients and shift reports for your staff.
            </p>
            <DemoExportButtons />
          </div>
        </div>
      )}

      {/* General Tab */}
      {activeTab === 'general' && (
      <div className="mx-auto max-w-2xl">
        {/* Theme Toggle */}
        <div className="mb-6">
          <ThemeToggle />
        </div>

        <form onSubmit={handleSave} className="space-y-6">
          {/* Basic Info */}
          <div className="glass rounded-2xl p-6">
            <h2 className="mb-4 font-display text-lg font-medium text-white">Basic Information</h2>
            
            <div className="space-y-4">
              <div>
                <label htmlFor="name" className="mb-2 block text-sm font-medium text-zinc-300">
                  Agency Name
                </label>
                <input
                  id="name"
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full rounded-lg border border-white/10 bg-white/5 px-4 py-2.5 text-white outline-none transition focus:border-shield-500/50"
                  required
                />
              </div>

              <div>
                <label htmlFor="description" className="mb-2 block text-sm font-medium text-zinc-300">
                  Description
                </label>
                <textarea
                  id="description"
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  rows={4}
                  placeholder="Tell venues about your agency..."
                  className="w-full resize-none rounded-lg border border-white/10 bg-white/5 px-4 py-2.5 text-white placeholder-zinc-500 outline-none transition focus:border-shield-500/50"
                />
              </div>
            </div>
          </div>

          {/* Rates */}
          <div className="glass rounded-2xl p-6">
            <h2 className="mb-4 font-display text-lg font-medium text-white">Pricing</h2>
            
            <div>
              <label htmlFor="rate" className="mb-2 block text-sm font-medium text-zinc-300">
                Default Commission Rate
              </label>
              <div className="relative max-w-xs">
                <input
                  id="rate"
                  type="number"
                  step="0.01"
                  min="0"
                  max="100"
                  value={formData.default_commission_rate}
                  onChange={(e) => setFormData({ ...formData, default_commission_rate: e.target.value })}
                  placeholder="15.00"
                  className="w-full rounded-lg border border-white/10 bg-white/5 py-2.5 pl-4 pr-10 text-white placeholder-zinc-500 outline-none transition focus:border-shield-500/50"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500">%</span>
              </div>
              <p className="mt-2 text-xs text-zinc-500">
                Taken from each shift your staff work. You can override this per staff member.
              </p>
            </div>
          </div>

          {/* Location */}
          <div className="glass rounded-2xl p-6">
            <h2 className="mb-4 font-display text-lg font-medium text-white">Location</h2>
            
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="city" className="mb-2 block text-sm font-medium text-zinc-300">
                  City
                </label>
                <input
                  id="city"
                  type="text"
                  value={formData.city}
                  onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                  placeholder="e.g. London"
                  className="w-full rounded-lg border border-white/10 bg-white/5 px-4 py-2.5 text-white placeholder-zinc-500 outline-none transition focus:border-shield-500/50"
                />
              </div>
              <div>
                <label htmlFor="postcode" className="mb-2 block text-sm font-medium text-zinc-300">
                  Postcode
                </label>
                <input
                  id="postcode"
                  type="text"
                  value={formData.postcode}
                  onChange={(e) => setFormData({ ...formData, postcode: e.target.value })}
                  placeholder="e.g. SW1A 1AA"
                  className="w-full rounded-lg border border-white/10 bg-white/5 px-4 py-2.5 text-white placeholder-zinc-500 outline-none transition focus:border-shield-500/50"
                />
              </div>
            </div>
          </div>

          <div className="glass rounded-2xl p-6">
            <h2 className="mb-1 font-display text-lg font-medium text-white">
              Cover Sourcing Preferences
            </h2>
            <p className="mb-5 text-xs text-zinc-500">
              Tune how the platform escalates when a guard goes silent or fails to arrive on
              jobs you post.
            </p>
            <div className="space-y-4">
              <button
                type="button"
                onClick={() =>
                  setFormData((p) => ({ ...p, is_rural: !p.is_rural }))
                }
                className="flex w-full items-start justify-between gap-4 rounded-lg border border-white/10 bg-white/[0.02] p-4 text-left transition hover:bg-white/[0.04]"
              >
                <div className="flex-1">
                  <div className="text-sm font-medium text-white">
                    Rural / hard-to-reach sites
                  </div>
                  <p className="mt-1 text-xs text-zinc-500">
                    Multiplies distance thresholds by 2.5×. Use this if your jobs are often
                    in villages or anywhere that &quot;5 km from site&quot; is too tight to be a
                    useful warning.
                  </p>
                </div>
                <span
                  className={`relative mt-1 h-6 w-12 shrink-0 rounded-full transition ${
                    formData.is_rural ? "bg-[#00d4aa]" : "bg-white/20"
                  }`}
                >
                  <span
                    className={`absolute top-1 h-4 w-4 rounded-full bg-white transition ${
                      formData.is_rural ? "left-7" : "left-1"
                    }`}
                  />
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setFormData((p) => ({ ...p, is_critical: !p.is_critical }))
                }
                className="flex w-full items-start justify-between gap-4 rounded-lg border border-white/10 bg-white/[0.02] p-4 text-left transition hover:bg-white/[0.04]"
              >
                <div className="flex-1">
                  <div className="text-sm font-medium text-white">Critical site tier</div>
                  <p className="mt-1 text-xs text-zinc-500">
                    Cover sourcing fires{" "}
                    <span className="text-amber-300">earlier</span>: we start contacting
                    standby guards 20 minutes before scheduled start, and mark a no-show
                    just 5 minutes after. Best for sites that can&apos;t afford any exposure
                    window.
                  </p>
                </div>
                <span
                  className={`relative mt-1 h-6 w-12 shrink-0 rounded-full transition ${
                    formData.is_critical ? "bg-[#00d4aa]" : "bg-white/20"
                  }`}
                >
                  <span
                    className={`absolute top-1 h-4 w-4 rounded-full bg-white transition ${
                      formData.is_critical ? "left-7" : "left-1"
                    }`}
                  />
                </span>
              </button>
            </div>
          </div>

          {/* Success Message */}
          {success && (
            <div className="rounded-xl bg-emerald-500/20 px-4 py-3 text-sm text-emerald-400">
              Settings saved successfully!
            </div>
          )}

          {/* Save Button */}
          <button
            type="submit"
            disabled={isSaving}
            className="w-full rounded-xl bg-shield-500 px-4 py-3 text-sm font-medium text-white shadow-glow-sm transition hover:bg-shield-400 disabled:opacity-50"
          >
            {isSaving ? "Saving..." : "Save Changes"}
          </button>
        </form>

        {/* Verification Status */}
        <div className="mt-6 glass rounded-2xl p-6">
          <h2 className="mb-4 font-display text-lg font-medium text-white">Verification Status</h2>
          
          <div className="flex items-center gap-3">
            {agency?.insurance_verified ? (
              <>
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-500/20">
                  <svg className="h-5 w-5 text-emerald-400" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                  </svg>
                </div>
                <div>
                  <p className="font-medium text-white">Verified Agency</p>
                  <p className="text-sm text-zinc-400">Your agency has been verified</p>
                </div>
              </>
            ) : (
              <>
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-amber-500/20">
                  <svg className="h-5 w-5 text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                  </svg>
                </div>
                <div>
                  <p className="font-medium text-white">Verification Pending</p>
                  <p className="text-sm text-zinc-400">Complete verification to unlock more features</p>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
      )}
    </div>
  );
}
