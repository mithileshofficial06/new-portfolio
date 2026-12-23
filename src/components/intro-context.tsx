"use client";

import { createContext, useContext } from "react";

/**
 * shut:  the visitor is at the desk, and the browser leaves out the rest
 * ready: still at the desk, but the rest is laid out, waiting to be opened
 * open:  the visitor has gone into the computer and the site is theirs
 */
export type Door = "shut" | "ready" | "open";

export const DoorContext = createContext<Door>("shut");

/** Moves the door on. It never goes back. */
export const OpenContext = createContext<(door: Door) => void>(() => {});

export const useDoor = () => useContext(DoorContext);
export const useOpenDoor = () => useContext(OpenContext);

/** True once the visitor is inside. */
export const useIntroReady = () => useContext(DoorContext) === "open";
