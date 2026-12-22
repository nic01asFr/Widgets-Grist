   Hote grain-rpc : ce que Grist fait cote document pour un widget
   (WidgetFrame, GristViewImpl, GristDocAPIImpl, WidgetAPIImpl,
   CustomSectionAPIImpl, notifiers). Sert aussi bien au remplacant local de
   grist-plugin-api qu'au vrai script (widget externe charge par son adresse).
   ========================================================================= */
/* Couleurs du theme GristLight telles que WidgetFrame les envoie
   (convertThemeKeysToCssVars(getThemeObject('GristLight'))), calculees
   depuis grist-core (app/common/themes/GristLight.ts, Base.ts,
   ThemePrefs.ts ; depot du 16/10/2025). Les references var(--grist-theme-*)
   se resolvent entre elles, comme dans Grist. */
const THEME_GRIST_CLAIR = {"white":"#ffffff","black":"#000000","error":"#d0021b","error-light":"#ff6666","warning":"#dd962c","warning-light":"#f9ae41","info":"#3b82f6","info-light":"#87b2f9","logo-bg":"#040404","logo-size":"22px 22px","font-family":"-apple-system,BlinkMacSystemFont,Segoe UI,Liberation Sans,\n    Helvetica,Arial,sans-serif,Apple Color Emoji,Segoe UI Emoji,Segoe UI Symbol","font-family-data":"Liberation Sans,Helvetica,Arial,sans-serif,Apple Color Emoji,Segoe UI Emoji,Segoe UI Symbol","xx-small-font-size":"8px","x-small-font-size":"10px","small-font-size":"11px","medium-font-size":"13px","intro-font-size":"14px","large-font-size":"16px","x-large-font-size":"18px","xx-large-font-size":"20px","xxx-large-font-size":"22px","big-control-font-size":"13px","header-control-font-size":"22px","big-control-text-weight":"500","header-control-text-weight":"600","body":"#262633","emphasis":"var(--grist-theme-black)","secondary":"#929299","very-light":"var(--grist-theme-white)","bg-default":"var(--grist-theme-white)","bg-secondary":"#f7f7f7","bg-tertiary":"rgba(217,217,217,0.6)","bg-emphasis":"#262633","decoration":"#d9d9d9","decoration-secondary":"#e8e8e8","decoration-tertiary":"#d9d9d9","primary":"#16b378","primary-muted":"#009058","primary-dim":"#007548","primary-emphasis":"#b1ffe2","primary-translucent":"rgba(22, 179, 120, 0.5)","control-border-radius":"4px","token-cursor":"var(--grist-theme-primary)","token-cursor-inactive":"#a2e1c9","token-selection":"rgba(22,179,120,0.15)","token-selection-opaque":"#dcf4eb","token-selection-darker-opaque":"#d6eee5","token-selection-darker":"rgba(22,179,120,0.25)","token-selection-darkest":"rgba(22,179,120,0.35)","token-hover":"#bfbfbf","backdrop":"rgba(38,38,51,0.9)","text":"var(--grist-theme-body)","text-light":"var(--grist-theme-secondary)","text-dark":"var(--grist-theme-emphasis)","text-disabled":"var(--grist-theme-secondary)","text-danger":"#ffa500","page-bg":"var(--grist-theme-bg-secondary)","page-panels-main-panel-bg":"var(--grist-theme-bg-default)","page-panels-left-panel-bg":"var(--grist-theme-bg-secondary)","page-panels-right-panel-bg":"var(--grist-theme-bg-secondary)","page-panels-top-header-bg":"var(--grist-theme-bg-default)","page-panels-bottom-footer-bg":"var(--grist-theme-bg-default)","page-panels-border":"var(--grist-theme-bg-tertiary)","page-panels-border-resizing":"var(--grist-theme-primary)","page-panels-side-panel-opener-fg":"var(--grist-theme-secondary)","page-panels-side-panel-opener-active-fg":"var(--grist-theme-white)","page-panels-side-panel-opener-active-bg":"var(--grist-theme-primary)","add-new-circle-fg":"var(--grist-theme-white)","add-new-circle-bg":"var(--grist-theme-primary-muted)","add-new-circle-hover-bg":"var(--grist-theme-primary-dim)","add-new-circle-small-fg":"var(--grist-theme-white)","add-new-circle-small-bg":"var(--grist-theme-primary)","add-new-circle-small-hover-bg":"var(--grist-theme-primary-muted)","top-bar-button-primary-fg":"var(--grist-theme-primary)","top-bar-button-secondary-fg":"var(--grist-theme-secondary)","top-bar-button-disabled-fg":"var(--grist-theme-decoration)","notifications-panel-header-bg":"var(--grist-theme-bg-secondary)","notifications-panel-body-bg":"var(--grist-theme-bg-default)","notifications-panel-border":"var(--grist-theme-decoration)","toast-bg":"#040404","toast-text-light":"var(--grist-theme-secondary)","toast-text":"var(--grist-theme-white)","toast-memo-text":"var(--grist-theme-very-light)","toast-error-icon":"var(--grist-theme-error)","toast-error-bg":"var(--grist-theme-error)","toast-success-icon":"var(--grist-theme-primary-muted)","toast-success-bg":"var(--grist-theme-primary-muted)","toast-warning-icon":"var(--grist-theme-warning-light)","toast-warning-bg":"var(--grist-theme-warning)","toast-info-icon":"var(--grist-theme-info)","toast-info-bg":"var(--grist-theme-info)","toast-control-info-fg":"var(--grist-theme-info-light)","toast-control-fg":"var(--grist-theme-primary)","tooltip-bg":"rgba(0, 0, 0, 0.75)","tooltip-close-button-hover-fg":"var(--grist-theme-black)","tooltip-fg":"var(--grist-theme-white)","tooltip-icon":"var(--grist-theme-secondary)","tooltip-close-button-fg":"var(--grist-theme-white)","tooltip-close-button-hover-bg":"var(--grist-theme-white)","modal-backdrop":"var(--grist-theme-backdrop)","modal-bg":"var(--grist-theme-bg-default)","modal-border":"var(--grist-theme-decoration-secondary)","modal-border-dark":"var(--grist-theme-decoration)","modal-border-hover":"var(--grist-theme-secondary)","modal-close-button-fg":"var(--grist-theme-secondary)","modal-backdrop-close-button-fg":"var(--grist-theme-primary)","modal-backdrop-close-button-hover-fg":"var(--grist-theme-primary-emphasis)","popup-bg":"var(--grist-theme-bg-default)","popup-secondary-bg":"var(--grist-theme-bg-secondary)","popup-close-button-fg":"var(--grist-theme-secondary)","progress-bar-fg":"var(--grist-theme-primary)","progress-bar-bg":"var(--grist-theme-decoration)","hover":"var(--grist-theme-bg-tertiary)","link":"var(--grist-theme-primary)","link-hover":"var(--grist-theme-primary)","cell-editor-placeholder-fg":"var(--grist-theme-secondary)","cell-editor-bg":"var(--grist-theme-bg-default)","cursor":"var(--grist-theme-token-cursor)","cursor-inactive":"var(--grist-theme-token-cursor-inactive)","cursor-readonly":"var(--grist-theme-secondary)","table-header-fg":"var(--grist-theme-emphasis)","table-header-selected-fg":"var(--grist-theme-emphasis)","table-header-bg":"var(--grist-theme-bg-secondary)","table-body-bg":"var(--grist-theme-bg-default)","table-body-border":"var(--grist-theme-decoration)","table-cell-summary-bg":"var(--grist-theme-bg-tertiary)","card-compact-record-bg":"var(--grist-theme-bg-default)","card-form-label":"var(--grist-theme-secondary)","card-compact-label":"var(--grist-theme-secondary)","card-blocks-label":"var(--grist-theme-secondary)","card-compact-border":"var(--grist-theme-decoration)","card-editing-layout-border":"var(--grist-theme-decoration)","card-list-form-border":"var(--grist-theme-decoration)","card-list-blocks-border":"var(--grist-theme-decoration)","selection-opaque-fg":"var(--grist-theme-emphasis)","widget-bg":"var(--grist-theme-bg-default)","widget-border":"var(--grist-theme-decoration)","widget-active-border":"var(--grist-theme-primary)","widget-active-non-focused-border":"var(--grist-theme-primary-translucent)","widget-inactive-stripes-light":"var(--grist-theme-bg-secondary)","pinned-doc-footer-bg":"var(--grist-theme-bg-default)","pinned-doc-border":"var(--grist-theme-bg-tertiary)","pinned-doc-border-hover":"var(--grist-theme-secondary)","pinned-doc-editor-bg":"var(--grist-theme-bg-tertiary)","raw-data-table-border":"var(--grist-theme-bg-tertiary)","raw-data-table-border-hover":"var(--grist-theme-secondary)","control-fg":"var(--grist-theme-primary)","control-primary-fg":"var(--grist-theme-white)","control-primary-bg":"var(--grist-theme-primary)","control-primary-hover-bg":"var(--grist-theme-primary-muted)","control-secondary-fg":"var(--grist-theme-secondary)","control-secondary-disabled-fg":"var(--grist-theme-decoration)","control-secondary-hover-fg":"var(--grist-theme-body)","control-secondary-hover-bg":"var(--grist-theme-decoration)","checkbox-bg":"var(--grist-theme-bg-default)","checkbox-selected-bg":"var(--grist-theme-primary)","checkbox-disabled-bg":"var(--grist-theme-decoration)","checkbox-border":"var(--grist-theme-decoration)","move-docs-selected-fg":"var(--grist-theme-white)","move-docs-selected-bg":"var(--grist-theme-primary)","move-docs-disabled-bg":"var(--grist-theme-decoration)","filter-bar-button-saved-fg":"var(--grist-theme-white)","filter-bar-button-saved-hover-bg":"var(--grist-theme-decoration)","icon-disabled":"var(--grist-theme-secondary)","icon-button-fg":"var(--grist-theme-white)","icon-button-primary-bg":"var(--grist-theme-primary)","icon-button-secondary-bg":"var(--grist-theme-decoration)","icon-button-secondary-hover-bg":"var(--grist-theme-secondary)","left-panel-active-page-fg":"var(--grist-theme-very-light)","left-panel-active-page-bg":"var(--grist-theme-bg-emphasis)","left-panel-page-options-bg":"var(--grist-theme-secondary)","left-panel-page-options-hover-fg":"var(--grist-theme-white)","left-panel-page-options-hover-bg":"var(--grist-theme-decoration)","left-panel-page-options-selected-hover-bg":"var(--grist-theme-secondary)","left-panel-page-initials-fg":"var(--grist-theme-white)","right-panel-tab-fg":"var(--grist-theme-secondary)","right-panel-tab-bg":"var(--grist-theme-bg-default)","right-panel-tab-icon":"var(--grist-theme-secondary)","right-panel-tab-icon-hover":"var(--grist-theme-body)","right-panel-tab-border":"var(--grist-theme-bg-tertiary)","right-panel-tab-hover-bg":"var(--grist-theme-bg-default)","right-panel-tab-hover-fg":"var(--grist-theme-body)","right-panel-tab-selected-fg":"var(--grist-theme-body)","right-panel-tab-selected-bg":"var(--grist-theme-bg-secondary)","right-panel-tab-selected-icon":"var(--grist-theme-primary)","right-panel-subtab-fg":"#707070","right-panel-subtab-hover-fg":"var(--grist-theme-body)","right-panel-subtab-selected-fg":"var(--grist-theme-body)","right-panel-subtab-selected-underline":"var(--grist-theme-primary)","right-panel-disabled-overlay":"var(--grist-theme-bg-secondary)","right-panel-toggle-button-enabled-fg":"var(--grist-theme-white)","right-panel-toggle-button-enabled-bg":"var(--grist-theme-bg-emphasis)","right-panel-custom-widget-button-fg":"var(--grist-theme-body)","right-panel-custom-widget-button-bg":"var(--grist-theme-decoration)","document-history-snapshot-fg":"var(--grist-theme-body)","document-history-snapshot-selected-fg":"var(--grist-theme-very-light)","document-history-snapshot-bg":"var(--grist-theme-bg-default)","document-history-snapshot-selected-bg":"var(--grist-theme-bg-emphasis)","document-history-activity-text":"var(--grist-theme-body)","document-history-activity-text-light":"var(--grist-theme-secondary)","document-history-table-header-fg":"var(--grist-theme-emphasis)","document-history-table-border-light":"var(--grist-theme-decoration)","accent-icon":"var(--grist-theme-primary)","accent-border":"var(--grist-theme-primary)","accent-text":"var(--grist-theme-primary)","input-fg":"var(--grist-theme-emphasis)","input-bg":"var(--grist-theme-bg-default)","input-disabled-fg":"var(--grist-theme-secondary)","input-disabled-bg":"var(--grist-theme-bg-secondary)","input-placeholder-fg":"var(--grist-theme-secondary)","input-border":"var(--grist-theme-decoration)","input-valid":"var(--grist-theme-primary)","input-focus":"#5e9ed6","input-readonly-bg":"var(--grist-theme-bg-secondary)","choice-token-fg":"var(--grist-theme-emphasis)","choice-token-blank-fg":"var(--grist-theme-secondary)","choice-token-selected-border":"var(--grist-theme-primary)","choice-token-invalid-fg":"var(--grist-theme-emphasis)","choice-token-invalid-border":"var(--grist-theme-error)","choice-entry-bg":"var(--grist-theme-bg-default)","choice-entry-border":"var(--grist-theme-decoration)","select-button-fg":"var(--grist-theme-body)","select-button-placeholder-fg":"var(--grist-theme-secondary)","select-button-bg":"var(--grist-theme-bg-default)","select-button-border":"var(--grist-theme-decoration)","menu-text":"var(--grist-theme-secondary)","menu-light-text":"var(--grist-theme-secondary)","menu-bg":"var(--grist-theme-bg-default)","menu-subheader-fg":"var(--grist-theme-body)","menu-item-fg":"var(--grist-theme-emphasis)","menu-item-selected-fg":"var(--grist-theme-white)","menu-item-selected-bg":"var(--grist-theme-primary)","menu-item-disabled-fg":"var(--grist-theme-decoration)","menu-item-icon-fg":"var(--grist-theme-secondary)","menu-item-icon-selected-fg":"var(--grist-theme-white)","autocomplete-match-text":"var(--grist-theme-primary)","autocomplete-add-new-circle-fg":"var(--grist-theme-white)","autocomplete-add-new-circle-bg":"var(--grist-theme-primary)","autocomplete-add-new-circle-selected-bg":"var(--grist-theme-primary-muted)","autocomplete-selected-match-text":"var(--grist-theme-primary-emphasis)","search-prev-next-button-fg":"var(--grist-theme-secondary)","loader-fg":"var(--grist-theme-primary)","loader-bg":"var(--grist-theme-decoration)","site-switcher-active-fg":"var(--grist-theme-white)","doc-menu-doc-options-fg":"var(--grist-theme-decoration)","doc-menu-doc-options-hover-fg":"var(--grist-theme-secondary)","doc-menu-doc-options-hover-bg":"var(--grist-theme-decoration)","shortcut-key-fg":"var(--grist-theme-emphasis)","shortcut-key-secondary-fg":"var(--grist-theme-secondary)","shortcut-key-bg":"var(--grist-theme-bg-default)","shortcut-key-border":"var(--grist-theme-secondary)","breadcrumbs-tag-fg":"var(--grist-theme-white)","breadcrumbs-tag-alert-fg":"var(--grist-theme-error)","widget-picker-item-selected-bg":"var(--grist-theme-bg-tertiary)","widget-picker-item-disabled-bg":"var(--grist-theme-bg-tertiary)","widget-picker-primary-bg":"var(--grist-theme-bg-default)","widget-picker-secondary-bg":"var(--grist-theme-bg-secondary)","widget-picker-icon":"var(--grist-theme-secondary)","widget-picker-primary-icon":"var(--grist-theme-primary)","widget-picker-border":"var(--grist-theme-bg-tertiary)","importer-active-file-bg":"var(--grist-theme-primary)","importer-table-info-border":"var(--grist-theme-decoration)","importer-preview-border":"var(--grist-theme-decoration)","importer-match-icon":"var(--grist-theme-decoration)","importer-skipped-table-overlay":"var(--grist-theme-bg-tertiary)","importer-active-file-fg":"var(--grist-theme-white)","importer-inactive-file-fg":"var(--grist-theme-white)","menu-toggle-fg":"var(--grist-theme-secondary)","menu-toggle-bg":"var(--grist-theme-bg-default)","menu-toggle-border":"var(--grist-theme-secondary)","info-button-fg":"#8f8f8f","info-button-hover-fg":"#707070","info-button-active-fg":"#5c5c5c","button-group-bg":"transparent","button-group-fg":"var(--grist-theme-body)","button-group-light-fg":"var(--grist-theme-secondary)","button-group-icon":"var(--grist-theme-secondary)","button-group-border":"var(--grist-theme-decoration)","button-group-selected-fg":"var(--grist-theme-very-light)","button-group-light-selected-fg":"var(--grist-theme-primary)","button-group-selected-bg":"var(--grist-theme-bg-emphasis)","button-group-selected-border":"var(--grist-theme-bg-emphasis)","access-rules-table-header-fg":"var(--grist-theme-body)","access-rules-table-header-bg":"var(--grist-theme-bg-tertiary)","access-rules-table-body-fg":"var(--grist-theme-secondary)","access-rules-table-body-light-fg":"var(--grist-theme-decoration)","access-rules-table-border":"var(--grist-theme-secondary)","access-rules-column-list-border":"var(--grist-theme-decoration)","access-rules-column-item-fg":"var(--grist-theme-body)","access-rules-column-item-icon-fg":"var(--grist-theme-secondary)","access-rules-column-item-icon-hover-fg":"var(--grist-theme-very-light)","access-rules-column-item-icon-hover-bg":"var(--grist-theme-secondary)","access-rules-column-item-bg":"var(--grist-theme-decoration-secondary)","access-rules-formula-editor-bg":"var(--grist-theme-bg-default)","access-rules-formula-editor-bg-disabled":"var(--grist-theme-decoration-secondary)","access-rules-formula-editor-border-hover":"var(--grist-theme-decoration)","access-rules-formula-editor-focus":"var(--grist-theme-primary)","cell-fg":"var(--grist-theme-emphasis)","cell-bg":"var(--grist-theme-bg-default)","chart-bg":"var(--grist-theme-bg-default)","comments-popup-header-bg":"var(--grist-theme-bg-secondary)","comments-popup-body-bg":"var(--grist-theme-bg-default)","comments-popup-border":"var(--grist-theme-decoration)","comments-panel-topic-bg":"var(--grist-theme-bg-default)","date-picker-today-fg":"var(--grist-theme-white)","date-picker-today-bg":"var(--grist-theme-primary)","date-picker-today-bg-hover":"var(--grist-theme-primary-muted)","tutorials-popup-border":"var(--grist-theme-decoration)","tutorials-popup-header-fg":"var(--grist-theme-white)","ace-autocomplete-link":"var(--grist-theme-primary)","ace-editor-bg":"var(--grist-theme-bg-default)","ace-autocomplete-highlighted-fg":"var(--grist-theme-emphasis)","color-select-bg":"var(--grist-theme-bg-default)","color-select-font-option-fg":"var(--grist-theme-body)","color-select-font-option-fg-selected":"var(--grist-theme-very-light)","color-select-font-option-bg-selected":"var(--grist-theme-bg-emphasis)","color-select-color-square-border-empty":"var(--grist-theme-body)","color-select-input-fg":"var(--grist-theme-secondary)","color-select-input-bg":"var(--grist-theme-bg-default)","color-select-input-border":"var(--grist-theme-decoration)","highlighted-code-fg":"var(--grist-theme-secondary)","highlighted-code-border":"var(--grist-theme-decoration)","login-page-bg":"var(--grist-theme-bg-default)","login-page-google-button-border":"var(--grist-theme-decoration)","formula-assistant-header-bg":"var(--grist-theme-bg-secondary)","formula-assistant-border":"var(--grist-theme-decoration)","formula-assistant-preformatted-text-bg":"var(--grist-theme-bg-secondary)","attachments-editor-button-hover-fg":"var(--grist-theme-primary)","attachments-editor-button-border":"var(--grist-theme-decoration)","attachments-editor-button-icon":"var(--grist-theme-secondary)","announcement-popup-fg":"var(--grist-theme-emphasis)","switch-inactive-slider":"var(--grist-theme-bg-secondary)","switch-inactive-pill":"var(--grist-theme-secondary)","switch-active-slider":"var(--grist-theme-primary-muted)","switch-active-pill":"var(--grist-theme-bg-default)","switch-hover-shadow":"var(--grist-theme-switch-active-slider)","widget-gallery-border-selected":"var(--grist-theme-primary)","widget-gallery-bg-hover":"var(--grist-theme-bg-secondary)","widget-gallery-secondary-header-fg":"var(--grist-theme-white)","app-header-bg":"var(--grist-theme-bg-default)","card-button-border-selected":"var(--grist-theme-primary)","card-button-shadow":"rgba(0,0,0,0.1)","formula-icon":"#D0D0D0","text-button-hover-bg":"transparent","text-button-hover-border":"transparent","kb-focus-highlight":"var(--grist-theme-primary)","user-list-remaining-users-bg":"var(--grist-theme-primary)","text-medium":"#494949","text-error":"var(--grist-theme-error)","text-error-hover":"#a10000","page-backdrop":"#808080","top-bar-button-error-fg":"var(--grist-theme-error)","toast-memo-bg":"var(--grist-theme-bg-emphasis)","modal-shadow-inner":"rgba(31,37,50,0.31)","modal-shadow-outer":"rgba(76,86,103,0.24)","popup-shadow-inner":"rgba(31,37,50,0.31)","popup-shadow-outer":"rgba(76,86,103,0.24)","prompt-fg":"#606060","progress-bar-error-fg":"var(--grist-theme-error)","hover-light":"var(--grist-theme-bg-secondary)","cell-editor-fg":"var(--grist-theme-body)","table-header-selected-bg":"var(--grist-theme-decoration-secondary)","table-header-border":"lightgrey","table-add-new-bg":"inherit","table-scroll-shadow":"#444444","table-frozen-columns-border":"#999999","table-drag-drop-indicator":"#808080","table-drag-drop-shadow":"#f0f0f0","card-compact-widget-bg":"var(--grist-theme-bg-tertiary)","card-blocks-bg":"var(--grist-theme-bg-tertiary)","card-form-border":"lightgrey","card-editing-layout-bg":"rgba(192,192,192,0.2)","selection":"var(--grist-theme-token-selection)","selection-darker":"var(--grist-theme-token-selection-darker)","selection-darkest":"var(--grist-theme-token-selection-darkest)","selection-opaque-bg":"var(--grist-theme-token-selection-opaque)","selection-opaque-dark-bg":"var(--grist-theme-token-selection-darker-opaque)","selection-header":"var(--grist-theme-bg-tertiary)","widget-inactive-stripes-dark":"var(--grist-theme-decoration-secondary)","control-hover-fg":"var(--grist-theme-primary-muted)","control-disabled-fg":"var(--grist-theme-white)","control-disabled-bg":"var(--grist-theme-secondary)","control-border":"1px solid #11B683","checkbox-border-hover":"var(--grist-theme-token-hover)","filter-bar-button-saved-bg":"var(--grist-theme-secondary)","icon-error":"var(--grist-theme-error)","icon-button-primary-hover-bg":"var(--grist-theme-primary-muted)","left-panel-page-hover-bg":"var(--grist-theme-bg-tertiary)","left-panel-disabled-page-fg":"#bdbdbd","left-panel-page-initials-bg":"var(--grist-theme-secondary)","left-panel-page-emoji-outline":"#bdbdbd","left-panel-page-emoji-fg":"var(--grist-theme-white)","right-panel-tab-button-hover-bg":"var(--grist-theme-primary-muted)","right-panel-toggle-button-disabled-fg":"var(--grist-theme-white)","right-panel-toggle-button-disabled-bg":"var(--grist-theme-decoration-secondary)","right-panel-field-settings-bg":"var(--grist-theme-decoration-secondary)","right-panel-field-settings-button-bg":"lightgrey","document-history-snapshot-border":"var(--grist-theme-bg-tertiary)","document-history-table-border":"lightgrey","input-invalid":"var(--grist-theme-error)","input-readonly-border":"var(--grist-theme-decoration-secondary)","choice-token-bg":"var(--grist-theme-decoration-secondary)","choice-token-selected-bg":"var(--grist-theme-decoration)","choice-token-invalid-bg":"var(--grist-theme-white)","choice-entry-border-hover":"var(--grist-theme-token-hover)","select-button-border-invalid":"var(--grist-theme-error)","menu-border":"var(--grist-theme-decoration-secondary)","menu-shadow":"rgba(38,38,51,0.6)","autocomplete-item-selected-bg":"var(--grist-theme-decoration-secondary)","search-border":"#808080","search-prev-next-button-bg":"var(--grist-theme-bg-tertiary)","site-switcher-active-bg":"var(--grist-theme-bg-emphasis)","shortcut-key-primary-fg":"var(--grist-theme-primary-muted)","breadcrumbs-tag-bg":"var(--grist-theme-secondary)","widget-picker-item-fg":"var(--grist-theme-body)","widget-picker-summary-icon":"var(--grist-theme-primary-muted)","widget-picker-shadow":"rgba(38,38,51,0.20)","code-view-text":"#444444","code-view-keyword":"#444444","code-view-comment":"#888888","code-view-meta":"#1f7199","code-view-title":"#880000","code-view-params":"#444444","code-view-string":"#880000","code-view-number":"#880000","code-view-builtin":"#397300","code-view-literal":"#78a960","importer-outside-bg":"var(--grist-theme-bg-secondary)","importer-main-content-bg":"var(--grist-theme-bg-default)","importer-inactive-file-bg":"var(--grist-theme-bg-tertiary)","menu-toggle-hover-fg":"var(--grist-theme-primary-muted)","menu-toggle-active-fg":"var(--grist-theme-primary-dim)","button-group-bg-hover":"var(--grist-theme-decoration)","button-group-border-hover":"var(--grist-theme-token-hover)","cell-zebra-bg":"#f8f8f8","chart-fg":"#444444","chart-legend-bg":"#ffffff80","chart-x-axis":"#444444","chart-y-axis":"#444444","comments-user-name-fg":"#494949","comments-panel-topic-border":"#cccccc","comments-panel-resolved-topic-bg":"#f0f0f0","date-picker-selected-fg":"var(--grist-theme-body)","date-picker-selected-bg":"var(--grist-theme-decoration)","date-picker-selected-bg-hover":"#cfcfcf","date-picker-range-start-end-bg":"var(--grist-theme-decoration)","date-picker-range-start-end-bg-hover":"#cfcfcf","date-picker-range-bg":"#eeeeee","date-picker-range-bg-hover":"var(--grist-theme-decoration)","tutorials-popup-box-bg":"#f5f5f5","tutorials-popup-code-fg":"#333333","tutorials-popup-code-bg":"var(--grist-theme-bg-default)","tutorials-popup-code-border":"#e1e4e5","ace-autocomplete-primary-fg":"#444444","ace-autocomplete-secondary-fg":"#8f8f8f","ace-autocomplete-bg":"#fbfbfb","ace-autocomplete-border":"lightgrey","ace-autocomplete-link-highlighted":"#009058","ace-autocomplete-active-line-bg":"#cad6fa","ace-autocomplete-line-border-hover":"#abbffe","ace-autocomplete-line-bg-hover":"rgba(233,233,253,0.4)","color-select-fg":"var(--grist-theme-body)","color-select-shadow":"rgba(38,38,51,0.6)","color-select-font-options-border":"var(--grist-theme-decoration)","color-select-font-option-bg-hover":"var(--grist-theme-decoration)","color-select-color-square-border":"var(--grist-theme-decoration)","highlighted-code-block-bg":"var(--grist-theme-bg-default)","highlighted-code-block-bg-disabled":"var(--grist-theme-decoration-secondary)","highlighted-code-bg-disabled":"var(--grist-theme-decoration-secondary)","login-page-backdrop":"#f5f8fa","login-page-line":"var(--grist-theme-bg-secondary)","login-page-google-button-fg":"var(--grist-theme-body)","login-page-google-button-bg":"var(--grist-theme-bg-secondary)","login-page-google-button-bg-hover":"var(--grist-theme-decoration-secondary)","attachments-editor-button-fg":"var(--grist-theme-primary-muted)","attachments-editor-button-bg":"var(--grist-theme-white)","attachments-editor-button-hover-bg":"var(--grist-theme-decoration-secondary)","attachments-editor-border":"var(--grist-theme-decoration-secondary)","attachments-cell-icon-fg":"var(--grist-theme-white)","attachments-cell-icon-bg":"var(--grist-theme-decoration)","attachments-cell-icon-hover-bg":"var(--grist-theme-secondary)","announcement-popup-bg":"var(--grist-theme-token-selection-opaque)","scroll-shadow":"var(--grist-theme-bg-tertiary)","toggle-checkbox-fg":"#606060","numeric-spinner-fg":"#606060","widget-gallery-border":"var(--grist-theme-decoration)","widget-gallery-shadow":"rgba(0,0,0,0.1)","widget-gallery-secondary-header-bg":"var(--grist-theme-secondary)","widget-gallery-secondary-header-bg-hover":"#7e7e85","markdown-cell-light-bg":"var(--grist-theme-bg-secondary)","markdown-cell-light-border":"var(--grist-theme-decoration-secondary)","markdown-cell-medium-border":"var(--grist-theme-decoration)","app-header-border":"var(--grist-theme-decoration-secondary)","app-header-border-hover":"#b0b0b0","card-button-border":"var(--grist-theme-decoration)"};
class HoteWidget {
  constructor(section, iframe, info){
    this.section = section;
    this.iframe = iframe;
    this.info = info;
    this.acces = info.acces;
    this.options = info.widgetOptions ? JSON.parse(JSON.stringify(info.widgetOptions)) : null;
    this.colonnesDemandees = null;
    this.pret = false;
    this.minuteur = null;
    this.surPret = null; this.surDemandeAcces = null; this.surMappings = null;
    this._ecoute = this._ecoute.bind(this);
    window.addEventListener('message', this._ecoute);
    section._hote = this;
  }
  detruire(){
    window.removeEventListener('message', this._ecoute);
    clearTimeout(this.minuteur);
    if(this.section._hote === this) this.section._hote = null;
  }
  _envoyer(m){ const w = this.iframe.contentWindow; if(w) w.postMessage(m, '*'); }
  /* Grist retient ses evenements jusqu'au Ready du widget
     (rpc.queueOutgoingUntilReadyMessage) puis envoie l'etat complet : un
     evenement d'avant Ready n'apporte donc rien, il est laisse tomber. */
  _evenement(data){ if(this.pret) this._envoyer({ mtype: MsgType.Custom, data }); }
  /* ThemeNotifier : grist-plugin-api pose les variables --grist-theme-* et,
     sur fromReady, repond « themeInitialized ». Le theme clair de Grist
     (THEME_GRIST_CLAIR) : le calendrier de gristlabs, entre autres, tire ses
     couleurs de ces variables. */
  envoyerTheme(fromReady){ this._evenement({ theme: { appearance: 'light', name: 'GristLight', colors: THEME_GRIST_CLAIR }, fromReady: !!fromReady }); }
  peutLire(){ return rangAcces(this.acces) >= 1; }
  _rowId(){
    if(this.section.selectedRowId != null) return this.section.selectedRowId;
    return filteredRowsFor(this.section).length ? undefined : 'new';
  }
  /* ConfigNotifier : { options, settings: { accessLevel, linking } } */
  envoyerConfig(fromReady){
    this._evenement({
      options: this.options,
      settings: {
        accessLevel: this.acces,
        linking: {
          asTarget: this.section.linkSrcSectionRef ? 'filter' : null,
          asSource: currentSections.some(s => s.linkSrcSectionRef === this.section.id),
        },
      },
      fromReady: !!fromReady,
    });
  }
  /* TableNotifier (donnees) et RecordNotifier (curseur), a partir de
     l'acces « read table » seulement, comme dans Grist */
  envoyerTable(mappingsChange){
    if(!this.peutLire()) return;
    this._evenement({ tableId: this.section.tableId, rowId: this._rowId(), dataChange: true, mappingsChange: !!mappingsChange });
  }
  envoyerCurseur(){
    if(!this.peutLire()) return;
    this._evenement({ tableId: this.section.tableId, rowId: this._rowId(), dataChange: false });
  }

  _ecoute(e){
    if(e.source !== this.iframe.contentWindow) return;
    const m = e.data;
    if(m && m.lecteurLS){ lsEcrire(m.lecteurLS); return; }
    if(m && m.lecteurGrist === 'charge'){ this.contenu = { texte: Number(m.texte) || 0, visibles: Number(m.visibles) || 0 }; return; }
    if(!m || typeof m.mtype !== 'number') return;
    if(m.mtype === MsgType.Ready){
      this.pret = true;
      etatWidgets.set(this.section.id, 'pret');
      if(this.surPret) this.surPret();
      majCouvertureBarre();
      // Grist differe ses notifications (debounce) : le configure() que
      // grist.ready() envoie juste apres Ready a le temps d'arriver
      clearTimeout(this.minuteur);
      this.minuteur = setTimeout(() => { this.envoyerTable(true); this.envoyerConfig(true); this.envoyerTheme(true); }, 30);
      return;
    }
    if(m.mtype !== MsgType.RpcCall) return;
    const { reqId, iface, meth } = m;
    const args = m.args || [];
    Promise.resolve().then(() => this._traiter(iface, meth, args)).then(
      data => { if(reqId !== undefined) this._envoyer({ mtype: MsgType.RpcRespData, reqId, data }); },
      err => {
        const mesg = (err && err.message) || String(err);
        // grain-rpc lit « mesg » ; l'ancien remplacant lisait error.message
        if(reqId !== undefined) this._envoyer({ mtype: MsgType.RpcRespErr, reqId, mesg, error: { message: mesg } });
      });
  }

  _exige(iface, meth, niveau){
    if(rangAcces(this.acces) < rangAcces(niveau)){
      throw new Error(`Accès refusé : ${iface}.${meth} demande le niveau « ${niveau} », ce widget a « ${this.acces} ».`);
    }
  }
  _traiter(iface, meth, args){
    switch(iface){
      case 'GristDocAPI':
        if(meth === 'getDocName'){ this._exige(iface, meth, 'read table'); return document.getElementById('docTitle').textContent; }
        this._exige(iface, meth, 'full');
        if(meth === 'listTables') return bridgeListTables();
        if(meth === 'fetchTable') return donneesTableBrutes(args[0]);
        if(meth === 'applyUserActions'){
          // la source peut ecrire de facon asynchrone (API serveur)
          return Promise.resolve(appliquerActions(args[0])).then(r => { rafraichirApresEcriture(); return r; });
        }
        if(meth === 'getAccessToken'){
          // pas de serveur Grist derriere ce fichier : un jeton factice, qui
          // echouera des qu'un widget s'en servira contre baseUrl ; on le dit
          if(this.surJeton) this.surJeton();
          return { token: 'local-no-real-token', baseUrl: 'https://local.invalid/api/docs/LOCAL', ttlMsecs: 600000 };
        }
        break;
      case 'LecteurLocal':
        if(meth === 'piece'){
          this._exige(iface, meth, 'read table');
          return typeof Donnees.piece === 'function' ? Donnees.piece(args[0]) : null;
        }
        if(meth === 'ajouterPiece'){
          this._exige(iface, meth, 'full');
          if(typeof Donnees.ajouterPiece !== 'function') throw new Error('pièces jointes non gérées par cette source');
          return Promise.resolve(Donnees.ajouterPiece(args[0])).then(id => { try{ marquerModifie(true); }catch(_){} return id; });
        }
        break;
      case 'GristView':
        this._exige(iface, meth, 'read table');
        if(meth === 'fetchSelectedTable') return this.tableSelectionnee(args[0] || {});
        if(meth === 'fetchSelectedRecord') return this.enregistrement(args[0], args[1] || {});
        if(meth === 'setCursorPos'){
          const p = args[0] || {};
          if(typeof p.rowId === 'number') selectionner(this.section, p.rowId);
          return null;
        }
        if(meth === 'setSelectedRows'){
          this.section.selectedRows = Array.isArray(args[0]) ? args[0].slice() : null;
          rafraichirDependants(this.section);
          return null;
        }
        if(meth === 'allowSelectBy'){
          // forme ancienne : active le lien et vide la selection
          this.section.allowSelectBy = true;
          this.section.selectedRows = [];
          rafraichirDependants(this.section);
          return null;
        }
        break;
      case 'CustomSectionAPI':
        if(meth === 'mappings') return this.mappings();
        if(meth === 'configure'){ this.configurer(args[0] || {}); return null; }
        break;
      case 'WidgetAPI':
        if(meth === 'getOptions') return this.options ?? null;
        if(meth === 'getOption') return this.options ? this.options[args[0]] : undefined;
        if(meth === 'setOptions'){
          const o = args[0];
          if(o === null || o === undefined || typeof o !== 'object') throw new Error('options must be a valid JSON object');
          this.changerOptions(JSON.parse(JSON.stringify(o)));
          return null;
        }
        if(meth === 'setOption'){ this.changerOptions({ ...(this.options || {}), [args[0]]: args[1] }); return null; }
        if(meth === 'clearOptions'){ this.changerOptions(null); return null; }
        break;
      case 'CommandAPI':
        if(meth === 'run') return null; // undo/redo/viewAsCard : rien de tel ici
        break;
    }
    throw new Error(`Méthode non gérée par le lecteur : ${iface}.${meth}`);
  }

  changerOptions(o){
    if(JSON.stringify(o) === JSON.stringify(this.options)) return;
    this.options = o;
    try{ enregistrerOptionsWidget(this.section, o); }catch(e){ console.error(e); }
    this.envoyerConfig(false);
  }
  /* CustomSectionAPIImpl.configure */
  configurer(s){
    if(s.requiredAccess && rangAcces(s.requiredAccess) > rangAcces(this.acces) && this.surDemandeAcces){
      this.surDemandeAcces(s.requiredAccess);
    }
    const avant = JSON.stringify(this.mappings());
    this.colonnesDemandees = s.columns !== undefined ? s.columns : null;
    if(s.allowSelectBy !== undefined) this.section.allowSelectBy = !!s.allowSelectBy;
    if(this.surMappings) this.surMappings();
    if(this.pret && JSON.stringify(this.mappings()) !== avant) this.envoyerTable(true);
  }
  /* ViewSectionRec.mappedColumns : null tant que le widget n'a rien demande
     ou que rien n'est enregistre ; sinon nom demande -> colId (ou liste). */
  _demandes(){
    return (this.colonnesDemandees || []).map(r => typeof r === 'string' ? { name: r } : r).filter(r => r && r.name);
  }
  mappings(){
    const demandes = this._demandes();
    const sauve = this.info.columnsMapping;
    if(!this.colonnesDemandees || !sauve) return null;
    const colMap = new Map(colonnesDeTable(this.section.tableRef).filter(estColonneNormale).map(c => [c.id, c]));
    const accepte = (d, c) => {
      const types = String(d.type || 'Any').split(',').map(x => x.trim());
      const pur = typeInfo(c.type).type;
      return types.includes(pur) || (types.includes('Any') && !d.strictType);
    };
    const res = {};
    for(const d of demandes){
      res[d.name] = d.allowMultiple ? [] : null;
      const m = sauve[d.name];
      if(!m) continue;
      if(d.allowMultiple){
        if(!Array.isArray(m)) continue;
        res[d.name] = m.filter(id => colMap.has(id) && accepte(d, colMap.get(id))).map(id => colMap.get(id).colId);
      } else {
        if(Array.isArray(m) || !colMap.has(m)) continue;
        const c = colMap.get(m);
        res[d.name] = accepte(d, c) ? c.colId : null;
      }
    }
    return res;
  }
  /* colonnes requises (non optionnelles) sans correspondance : Grist masque
     alors le widget ; le lecteur le laisse visible et le dit */
  colonnesManquantes(){
    const demandes = this._demandes();
    if(!demandes.length) return [];
    const m = this.mappings() || {};
    return demandes.filter(d => !d.optional && (Array.isArray(m[d.name]) ? !m[d.name].length : !m[d.name])).map(d => d.name);
  }
  colonnesVues(options){
    const toutes = colonnesDeTable(this.section.tableRef);
    const normales = toutes.filter(estColonneNormale);
    const m = this.mappings();
    if(m){
      const choisies = new Set(Object.values(m).flatMap(v => Array.isArray(v) ? v : [v]).filter(Boolean));
      return normales.filter(c => choisies.has(c.colId));
    }
    const inc = options.includeColumns;
    if(!inc || inc === 'shown'){
      const vues = new Set(this.section.fields.map(f => f.col && f.col.id));
      return normales.filter(c => vues.has(c.id));
    }
    if(this.acces !== 'full') throw new Error(`Setting includeColumns to ${inc} requires full access. Current access level is ${this.acces}`);
    return inc === 'normal' ? normales : toutes;
  }
  tableSelectionnee(options){
    const cols = this.colonnesVues(options);
    const expand = options.expandRefs ?? (options.cellFormat === 'typed' ? false : true);
    const rows = filteredRowsFor(this.section);
    const cache = new Map();
    const out = {};
    cols.forEach(c => { out[c.colId] = rows.map(r => valeurVue(c, r, expand, cache)); });
    out.id = rows.map(r => r.id);
    return out;
  }
  enregistrement(rowId, options){
    const row = this.section.allRows.find(r => r.id === rowId);
    if(!row) throw new Error('Ligne introuvable : ' + rowId);
    const expand = options.expandRefs ?? (options.cellFormat === 'typed' ? false : true);
    const cache = new Map();
    const out = { id: rowId };
    this.colonnesVues(options).forEach(c => { out[c.colId] = valeurVue(c, row, expand, cache); });
    return out;
  }
}

/* =========================================================================
