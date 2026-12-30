
"use client";

import React, { useEffect, useState } from "react";
import { doc, updateDoc } from "firebase/firestore";
import {
  Pencil,
  Save,
  ArrowLeft,
  ArchiveRestore,
  ClipboardList,
} from "lucide-react";

import { db } from "../../lib/firebase";
import {
  previewLegacySaleMigration,
  migrateLegacySale,
} from "../../lib/eventMigration";
import MenuConfigPanel from "./MenuConfigPanel";

import {
  SaleEvent,
  SaleEventStatus,
  MenuData,
  SaleInfo,
} from "../../lib/types";

interface EventManagementPanelProps {
  events: SaleEvent[];
  initialMenu: MenuData;
  initialSaleInfo: SaleInfo;
  onCreateEvent: (
    name: string,
    menu: MenuData,
    saleInfo: SaleInfo
  ) => Promise<void>;
  onActivateEvent: (eventId: string) => Promise<void>;
  onCloseEvent: (eventId: string) => Promise<void>;
  onArchiveEvent: (eventId: string) => Promise<void>;
  onDuplicateEvent: (event: SaleEvent) => Promise<void>;
  onViewOrders: (event: SaleEvent) => void;
}

const STATUS_LABELS: Record<SaleEventStatus, string> = {
  draft: "Draft",
  active: "Active",
  closed: "Closed",
  archived: "Archived",
};

export default function EventManagementPanel({
  events,
  initialMenu,
  initialSaleInfo,
  onCreateEvent,
  onActivateEvent,
  onCloseEvent,
  onArchiveEvent,
  onDuplicateEvent,
  onViewOrders,
}: EventManagementPanelProps) {
  const [localEvents, setLocalEvents] = useState(events);

  const [migrationPreview, setMigrationPreview] = useState<{
    ready: boolean;
    legacyOrderCount: number;
    alreadyMigratedCount: number;
    remainingToCopy: number;
    eventAlreadyExists: boolean;
  } | null>(null);

  const [migrationLoading, setMigrationLoading] = useState(false);
  const [migrationRunning, setMigrationRunning] = useState(false);
  const [migrationMessage, setMigrationMessage] = useState("");

  const [eventName, setEventName] = useState("");
  const [creating, setCreating] = useState(false);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);

  const [editName, setEditName] = useState("");
  const [editSaleInfo, setEditSaleInfo] = useState<SaleInfo | null>(null);
  const [editMenu, setEditMenu] = useState<MenuData | null>(null);

  const [savingDetails, setSavingDetails] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    setLocalEvents(events);
  }, [events]);

  const activeEvent = localEvents.find(
    (event) => event.status === "active"
  );

  const sortedEvents = [...localEvents].sort(
    (a, b) => b.createdAt - a.createdAt
  );

  const editingEvent = localEvents.find(
    (event) => event.id === editingEventId
  );

  // PREVIEW LEGACY V2 MIGRATION
  const handlePreviewMigration = async () => {
    setMigrationLoading(true);
    setMigrationMessage("");

    try {
      const preview = await previewLegacySaleMigration();
      setMigrationPreview(preview);
    } catch (err) {
      setMigrationMessage(
        err instanceof Error
          ? err.message
          : "Unable to preview the legacy sale data."
      );
    } finally {
      setMigrationLoading(false);
    }
  };

  // RUN LEGACY V2 MIGRATION
  const handleRunMigration = async () => {
    if (!migrationPreview?.ready) return;

    const confirmed = window.confirm(
      `This will copy ${migrationPreview.remainingToCopy} remaining V2 orders into a new Draft event. Your original V2 data will not be deleted or changed. Continue?`
    );

    if (!confirmed) return;

    setMigrationRunning(true);
    setMigrationMessage("");

    try {
      const eventId = await migrateLegacySale();

      const updatedPreview = await previewLegacySaleMigration();

      setMigrationPreview(updatedPreview);

      if (
        !updatedPreview.eventAlreadyExists ||
        updatedPreview.remainingToCopy > 0
      ) {
        setMigrationMessage(
          `Migration ran, but verification is incomplete. Event ID: ${eventId}. Please do not run the import again yet.`
        );
      } else {
        setMigrationMessage(
          `Migration completed and verified. Event ID: ${eventId}. ${updatedPreview.alreadyMigratedCount} orders imported. Refresh the page to see the event in All Events.`
        );
      }
    } catch (err) {
      setMigrationMessage(
        err instanceof Error
          ? `Migration failed: ${err.message}`
          : "The migration could not be completed."
      );
    } finally {
      setMigrationRunning(false);
    }
  };

  // CREATE EVENT
  async function handleCreateEvent(
    e: React.FormEvent<HTMLFormElement>
  ) {
    e.preventDefault();

    const name = eventName.trim();

    if (!name) {
      setError("Enter a name for the new sale.");
      return;
    }

    setCreating(true);
    setError("");
    setSuccess("");

    try {
      await onCreateEvent(name, initialMenu, initialSaleInfo);
      setEventName("");
      setSuccess("New draft event created.");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not create the event."
      );
    } finally {
      setCreating(false);
    }
  }

  // GENERAL EVENT ACTION
  async function handleAction(
    eventId: string,
    action: () => Promise<void>,
    successMessage: string
  ) {
    setProcessingId(eventId);
    setError("");
    setSuccess("");

    try {
      await action();
      setSuccess(successMessage);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "The event action could not be completed."
      );
    } finally {
      setProcessingId(null);
    }
  }

  // UNARCHIVE EVENT
  async function handleUnarchive(event: SaleEvent) {
    const confirmed = window.confirm(
      `Unarchive "${event.name}"? It will be restored to Closed Events. Its historical orders and records will remain intact.`
    );

    if (!confirmed) return;

    await handleAction(
      event.id,
      async () => {
        await updateDoc(doc(db, "events", event.id), {
          status: "closed",
          archivedAt: null,
          updatedAt: Date.now(),
        });

        setLocalEvents((previous) =>
          previous.map((item) =>
            item.id === event.id
              ? {
                  ...item,
                  status: "closed",
                  archivedAt: undefined,
                  updatedAt: Date.now(),
                }
              : item
          )
        );
      },
      "Sale successfully unarchived and restored to Closed Events."
    );
  }

  // OPEN DRAFT EDITOR
  function openDraftEditor(event: SaleEvent) {
    if (event.status !== "draft") return;

    setEditingEventId(event.id);
    setEditName(event.name);
    setEditSaleInfo({ ...event.saleInfo });

    setEditMenu({
      ...event.menu,
      meats: [...event.menu.meats],
      sides: [...event.menu.sides],
      breads: [...event.menu.breads],
      desserts: [...event.menu.desserts],
      drinks: [...event.menu.drinks],
      soldOut: [...(event.menu.soldOut || [])],
      plateOptions: event.menu.plateOptions.map((tier) => ({
        ...tier,
      })),
      pricing: { ...event.menu.pricing },
    });

    setError("");
    setSuccess("");
  }

  // CLOSE DRAFT EDITOR
  function closeDraftEditor() {
    setEditingEventId(null);
    setEditName("");
    setEditSaleInfo(null);
    setEditMenu(null);
    setError("");
  }

  // SAVE EVENT DETAILS
  async function handleSaveDetails(
    e: React.FormEvent<HTMLFormElement>
  ) {
    e.preventDefault();

    if (!editingEvent || !editSaleInfo) return;

    const name = editName.trim();

    if (!name) {
      setError("Enter an event name.");
      return;
    }

    setSavingDetails(true);
    setError("");
    setSuccess("");

    try {
      await updateDoc(doc(db, "events", editingEvent.id), {
        name,
        saleInfo: editSaleInfo,
        updatedAt: Date.now(),
      });

      setLocalEvents((previous) =>
        previous.map((event) =>
          event.id === editingEvent.id
            ? {
                ...event,
                name,
                saleInfo: editSaleInfo,
                updatedAt: Date.now(),
              }
            : event
        )
      );

      setSuccess("Event details saved.");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not save event details."
      );
    } finally {
      setSavingDetails(false);
    }
  }

  // SAVE EVENT MENU
  async function handleSaveMenu(updatedMenu: MenuData) {
    if (!editingEvent) return;

    setError("");
    setSuccess("");

    try {
      await updateDoc(doc(db, "events", editingEvent.id), {
        menu: updatedMenu,
        updatedAt: Date.now(),
      });

      setEditMenu(updatedMenu);

      setLocalEvents((previous) =>
        previous.map((event) =>
          event.id === editingEvent.id
            ? {
                ...event,
                menu: updatedMenu,
                updatedAt: Date.now(),
              }
            : event
        )
      );

      setSuccess("Menu changes saved.");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not save menu changes."
      );

      throw err;
    }
  }

  // EVENT STATUS STYLING
  function getStatusStyle(status: SaleEventStatus) {
    switch (status) {
      case "active":
        return "bg-green-100 text-green-800";
      case "draft":
        return "bg-gray-100 text-gray-700";
      case "closed":
        return "bg-amber-100 text-amber-800";
      case "archived":
        return "bg-slate-200 text-slate-600";
    }
  }

  // DRAFT EVENT EDITOR
  if (editingEvent && editMenu && editSaleInfo) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <button
              type="button"
              onClick={closeDraftEditor}
              className="mb-3 inline-flex items-center gap-2 text-sm font-semibold text-rose-300 hover:text-rose-200"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to Sale Events
            </button>

            <h2 className="text-2xl font-bold text-white">
              Edit Draft Event
            </h2>

            <p className="mt-1 text-sm text-stone-400">
              Configure this event without changing other events.
            </p>
          </div>

          <span className="rounded-full bg-gray-800 px-3 py-1 text-xs font-bold text-gray-200">
            Draft
          </span>
        </div>

        {error && (
          <div className="rounded-lg border border-red-800 bg-red-950/50 p-3 text-sm text-red-300">
            {error}
          </div>
        )}

        {success && (
          <div className="rounded-lg border border-green-800 bg-green-950/50 p-3 text-sm text-green-300">
            {success}
          </div>
        )}

        <section className="rounded-xl border border-stone-800 bg-stone-900 p-5 space-y-4">
          <h3 className="text-lg font-semibold text-white">
            Event Information
          </h3>

          <form onSubmit={handleSaveDetails} className="space-y-4">
            <div>
              <label className="mb-1 block text-sm font-medium text-stone-300">
                Event Name
              </label>
              <input
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                maxLength={100}
                required
                className="w-full rounded-lg border border-stone-700 bg-stone-950 px-3 py-2 text-sm text-white placeholder:text-stone-500 outline-none focus:border-rose-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-stone-300">
                Sale Title
              </label>
              <input
                type="text"
                value={editSaleInfo.title}
                onChange={(e) =>
                  setEditSaleInfo({
                    ...editSaleInfo,
                    title: e.target.value,
                  })
                }
                className="w-full rounded-lg border border-stone-700 bg-stone-950 px-3 py-2 text-sm text-white outline-none focus:border-rose-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-stone-300">
                Date & Time
              </label>
              <input
                type="text"
                value={editSaleInfo.dateTime}
                onChange={(e) =>
                  setEditSaleInfo({
                    ...editSaleInfo,
                    dateTime: e.target.value,
                  })
                }
                placeholder="Example: January 10, 2027 • 12 PM - 5 PM"
                className="w-full rounded-lg border border-stone-700 bg-stone-950 px-3 py-2 text-sm text-white placeholder:text-stone-500 outline-none focus:border-rose-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-stone-300">
                Pickup Location
              </label>
              <input
                type="text"
                value={editSaleInfo.location}
                onChange={(e) =>
                  setEditSaleInfo({
                    ...editSaleInfo,
                    location: e.target.value,
                  })
                }
                className="w-full rounded-lg border border-stone-700 bg-stone-950 px-3 py-2 text-sm text-white outline-none focus:border-rose-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-stone-300">
                Contact Information
              </label>
              <input
                type="text"
                value={editSaleInfo.contact}
                onChange={(e) =>
                  setEditSaleInfo({
                    ...editSaleInfo,
                    contact: e.target.value,
                  })
                }
                className="w-full rounded-lg border border-stone-700 bg-stone-950 px-3 py-2 text-sm text-white outline-none focus:border-rose-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-stone-300">
                Accepted Payment Methods
              </label>
              <input
                type="text"
                value={editSaleInfo.paymentMethods}
                onChange={(e) =>
                  setEditSaleInfo({
                    ...editSaleInfo,
                    paymentMethods: e.target.value,
                  })
                }
                className="w-full rounded-lg border border-stone-700 bg-stone-950 px-3 py-2 text-sm text-white outline-none focus:border-rose-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-stone-300">
                Additional Sale Notes
              </label>
              <textarea
                value={editSaleInfo.note}
                onChange={(e) =>
                  setEditSaleInfo({
                    ...editSaleInfo,
                    note: e.target.value,
                  })
                }
                rows={3}
                className="w-full rounded-lg border border-stone-700 bg-stone-950 px-3 py-2 text-sm text-white outline-none focus:border-rose-500"
              />
            </div>

            <button
              type="submit"
              disabled={savingDetails}
              className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-sm font-bold text-white hover:bg-rose-500 disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {savingDetails ? "Saving..." : "Save Event Details"}
            </button>
          </form>
        </section>

        <section className="space-y-4">
          <div>
            <h3 className="text-xl font-bold text-white">
              Event Menu & Pricing
            </h3>
            <p className="mt-1 text-sm text-stone-400">
              Menu changes save directly to this draft event.
            </p>
          </div>

          <MenuConfigPanel
            menu={editMenu}
            onSaveMenu={handleSaveMenu}
          />
        </section>

        <button
          type="button"
          onClick={closeDraftEditor}
          className="rounded-lg border border-stone-700 px-4 py-2 text-sm font-semibold text-stone-200 hover:bg-stone-800"
        >
          Done Editing
        </button>
      </div>
    );
  }

  // MAIN EVENT MANAGEMENT VIEW
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-gray-900">
          Sale Events
        </h2>
        <p className="mt-1 text-sm text-gray-500">
          Manage current sales, create new events, and access
          previous sale records.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {success && (
        <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700">
          {success}
        </div>
      )}

      {/* V2 DATA MIGRATION */}
      <section className="rounded-xl border border-gray-300 bg-white p-5 text-gray-900">
        <h3 className="text-lg font-semibold text-gray-900">
          Import Previous V2 Sales
        </h3>

        <p className="mt-1 text-sm text-gray-600">
          Preview your existing V2 sale settings and orders before
          importing them into the new event system.
        </p>

        <button
          type="button"
          onClick={handlePreviewMigration}
          disabled={migrationLoading || migrationRunning}
          className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {migrationLoading
            ? "Checking V2 Data..."
            : "Preview Old Sales Data"}
        </button>

        {migrationPreview && (
          <div className="mt-4 space-y-2 rounded-lg border border-gray-200 bg-gray-50 p-4 text-sm text-gray-800">
            <p>
              <strong>V2 Settings Found:</strong>{" "}
              {migrationPreview.ready ? "Yes" : "No"}
            </p>

            <p>
              <strong>Original Orders:</strong>{" "}
              {migrationPreview.legacyOrderCount}
            </p>

            <p>
              <strong>Already Imported:</strong>{" "}
              {migrationPreview.alreadyMigratedCount}
            </p>

            <p>
              <strong>Orders Remaining:</strong>{" "}
              {migrationPreview.remainingToCopy}
            </p>

            <p>
              <strong>Migration Event Exists:</strong>{" "}
              {migrationPreview.eventAlreadyExists ? "Yes" : "No"}
            </p>

            {migrationPreview.ready && (
              <button
                type="button"
                onClick={handleRunMigration}
                disabled={
                  migrationRunning ||
                  migrationLoading ||
                  migrationPreview.remainingToCopy === 0
                }
                className="mt-3 rounded-lg bg-green-600 px-4 py-2 font-medium text-white hover:bg-green-700 disabled:opacity-50"
              >
                {migrationRunning
                  ? "Importing..."
                  : "Import V2 Sales Data"}
              </button>
            )}
          </div>
        )}

        {migrationMessage && (
          <p className="mt-3 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800">
            {migrationMessage}
          </p>
        )}
      </section>

      {/* CURRENT SALE */}
      <section className="rounded-xl border border-gray-300 bg-white p-5 text-gray-900">
        <h3 className="text-lg font-semibold text-gray-900">
          Current Sale
        </h3>

        {activeEvent ? (
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-semibold text-gray-900">
                  {activeEvent.name}
                </p>
                <p className="text-sm text-gray-500">
                  {activeEvent.saleInfo.dateTime || "No date set"}
                </p>
              </div>

              <span className="rounded-full bg-green-100 px-3 py-1 text-xs font-semibold text-green-800">
                Active
              </span>
            </div>

            <p className="text-sm text-gray-600">
              {activeEvent.saleInfo.location || "No location set"}
            </p>

            <button
              type="button"
              disabled={processingId === activeEvent.id}
              onClick={() =>
                handleAction(
                  activeEvent.id,
                  () => onCloseEvent(activeEvent.id),
                  "Sale closed successfully."
                )
              }
              className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
            >
              {processingId === activeEvent.id
                ? "Processing..."
                : "Close Sale"}
            </button>
          </div>
        ) : (
          <p className="mt-3 text-sm text-gray-500">
            No active sale right now. Create or activate an event
            to get started.
          </p>
        )}
      </section>

      {/* CREATE NEW EVENT */}
      <section className="rounded-xl border border-gray-200 bg-white p-5">
        <h3 className="text-lg font-semibold text-gray-900">
          Create New Event
        </h3>

        <p className="mt-1 text-sm text-gray-500">
          Start with a copy of your supplied menu and sale details.
          You can customize them for the new event.
        </p>

        <form
          onSubmit={handleCreateEvent}
          className="mt-4 flex flex-col gap-3 sm:flex-row"
        >
          <input
            type="text"
            value={eventName}
            onChange={(e) => setEventName(e.target.value)}
            placeholder="Example: New Year's Plate Sale"
            maxLength={100}
            className="min-w-0 flex-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 placeholder:text-gray-500 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          />

          <button
            type="submit"
            disabled={creating || !eventName.trim()}
            className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {creating ? "Creating..." : "Create Draft"}
          </button>
        </form>
      </section>

      {/* ALL EVENTS */}
      <section className="rounded-xl border border-gray-200 bg-white p-5">
        <div className="mb-4">
          <h3 className="text-lg font-semibold text-gray-900">
            All Events
          </h3>
          <p className="text-sm text-gray-500">
            {localEvents.length} total event
            {localEvents.length === 1 ? "" : "s"}
          </p>
        </div>

        {sortedEvents.length === 0 ? (
          <p className="py-6 text-center text-sm text-gray-500">
            No events have been created yet.
          </p>
        ) : (
          <div className="divide-y divide-gray-100">
            {sortedEvents.map((event) => {
              const isProcessing = processingId === event.id;

              return (
                <div
                  key={event.id}
                  className="space-y-3 py-4 first:pt-0 last:pb-0"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h4 className="font-semibold text-gray-900">
                        {event.name}
                      </h4>

                      <p className="mt-1 text-xs text-gray-500">
                        {event.saleInfo.dateTime || "Date not set"}
                        {" · "}
                        {new Date(event.createdAt).toLocaleDateString()}
                      </p>
                    </div>

                    <span
                      className={`rounded-full px-3 py-1 text-xs font-semibold ${getStatusStyle(event.status)}`}
                    >
                      {STATUS_LABELS[event.status]}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {/* VIEW EVENT ORDERS */}
                    <button
                      type="button"
                      onClick={() => onViewOrders(event)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
                    >
                      <ClipboardList className="w-3.5 h-3.5" />
                      View Orders
                    </button>

                    {event.status === "draft" && (
                      <button
                        type="button"
                        onClick={() => openDraftEditor(event)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-blue-300 px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Edit Draft
                      </button>
                    )}

                    {event.status === "draft" && !activeEvent && (
                      <button
                        type="button"
                        disabled={isProcessing}
                        onClick={() =>
                          handleAction(
                            event.id,
                            () => onActivateEvent(event.id),
                            "Sale activated successfully."
                          )
                        }
                        className="rounded-lg bg-green-600 px-3 py-2 text-xs font-semibold text-white hover:bg-green-700 disabled:opacity-50"
                      >
                        Activate Sale
                      </button>
                    )}

                    {event.status === "draft" && activeEvent && (
                      <span className="self-center text-xs text-gray-500">
                        Close the current sale before activating.
                      </span>
                    )}

                    {event.status !== "active" &&
                      event.status !== "archived" && (
                        <button
                          type="button"
                          disabled={isProcessing}
                          onClick={() =>
                            handleAction(
                              event.id,
                              () => onDuplicateEvent(event),
                              "Event duplicated as a new draft."
                            )
                          }
                          className="rounded-lg border border-gray-300 px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                        >
                          Duplicate
                        </button>
                      )}

                    {event.status === "closed" && (
                      <button
                        type="button"
                        disabled={isProcessing}
                        onClick={() => {
                          if (
                            window.confirm(
                              `Archive "${event.name}"? Its historical records will be retained.`
                            )
                          ) {
                            void handleAction(
                              event.id,
                              () => onArchiveEvent(event.id),
                              "Event archived."
                            );
                          }
                        }}
                        className="rounded-lg border border-gray-300 px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                      >
                        Archive
                      </button>
                    )}

                    {event.status === "archived" && (
                      <button
                        type="button"
                        disabled={isProcessing}
                        onClick={() => handleUnarchive(event)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-blue-300 px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-50"
                      >
                        <ArchiveRestore className="w-3.5 h-3.5" />
                        {isProcessing
                          ? "Unarchiving..."
                          : "Unarchive"}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
