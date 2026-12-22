'use strict';
/*
 * TaskRouter — moves tagged tasks into the note that collects them, leaving a link behind.
 * By Kevin Mulholland + Claude, https://github.com/27escape/task-router-obsidian (MIT licence).
 * Built from src/ by tools/build.mjs; each part starts with a "@src" line.
 *
 * Everything runs locally: no network requests, no telemetry, no eval, no shell access,
 * no system notifications. Notes are only changed to move a task or, when switched on, to set a task's checkbox
 * from its linked note's status, as described in docs/spec.md.
 */
const { Plugin: ObsidianPlugin, Notice, ItemView, Modal, PluginSettingTab, Setting, Platform, TFile, moment, MarkdownRenderer, TFolder, AbstractInputSuggest, ExtraButtonComponent, DropdownComponent, editorInfoField } = require('obsidian');
