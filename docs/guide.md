[FormSpud](../README.md) · [Open Studio](https://formspud.com/) · [Templates](../examples/README.md)

# Studio guide

[Try a template](#try-it) · [Build a calculator](#create-a-project) · [Formulas](#formula-rules) · [Branding](#brand-the-application) · [Workflows](workflows.md) · [File compatibility](#limits-and-compatibility)

A **schema** is a reusable form designed on a grid. A **page** is a screen in the finished app. Each **slot** places content on a page. A fixed slot can show a single form, while a collection lets the person using the app add entries.

## Try it

1. Open the [House Estimator](https://formspud.com/#try/house-estimator) and choose **Use template**. Studio opens on Pages. Select **Kitchen** in the sidebar. B8 multiplies B4 by D4. Change B4 from 15 to 20 to see the area and flooring cost recalculate. Use the formula bar or the inspector and press Enter.
2. Select **Preview**. The sample starts with a kitchen and a bathroom. On **Rooms**, add another kitchen and give it different dimensions. **Estimate** sums the areas and groups the bar chart by flooring.
3. Set **House type** to Apartment on **House info**. Garage disappears from the add dialog. A garage previously added remains visible, flagged and counted until you remove it.
4. **Exit preview** discards the preview session. **Save JSON** downloads the editable project. **Open** imports that file. Save your project before closing Studio.
5. **Publish** downloads one HTML file. Open it directly in a browser or send a copy. It contains the runtime, current project defaults and assets, without Studio. Local files are the default. To embed the app, customize its toolbar or connect your own server, open **Publishing** and follow the [integration guide](integration.md).

The player opens and saves separate customer documents. Save uses browser file pickers where available and otherwise downloads JSON. **Export JSON** always downloads. **Save filled HTML** produces a new interactive copy with customer data embedded. That file contains the entered data in readable form. Treat it like the original document. Hidden calculations are omitted from the visible form but are inspectable in the offline file.

## Library and local recovery

Search by name, description or features such as “charts” or “collections”. Filter by category and difficulty. **Try it** runs a temporary session. The toolbar lets you download the sample project or its standalone HTML. **Use template** starts from the template defaults with a new project ID and data version 1. It records the template ID and revision and keeps internal links intact. Trial answers are separate. **Open project** preserves the original project ID and data version.

Click the FormSpud logo to return home while keeping the editor session in this tab. Select **Resume** to continue. By default, closing or reloading loses unsaved work. The project menu offers **Local recovery** for one opt-in draft in this browser profile. Enabling it for another project replaces the previous draft. Turn it off to delete the draft, or choose Discard on the home screen after a reload. Recovery uses IndexedDB and can be unavailable, particularly with restricted browser storage. Always download project JSON for a durable copy. Recovery excludes customer documents and trial answers.

## The finished app

In the [live example](https://formspud.com/#try/house-estimator), open **Rooms**. Choose **Add Room → Kitchen** and change the first kitchen’s length to 20. On **Estimate**, the two kitchens contribute 240 and 180 square feet of hardwood. The bathroom adds 80 square feet of tile. The estimate uses the sample rate of $150 per square foot.

![Published House Estimator showing 500 square feet, a $75,000 estimate and a chart of hardwood and tile](images/estimate.png)

## Create a project

For optional browser agent assistance, see the [WebMCP setup and tool guide](webmcp.md). Access is off by default.

Choose **New project** from the home screen or the project menu. Enter a name, then **Add schema**. The following layout works well for small calculators.

| Position | What to enter | Result |
| --- | --- | --- |
| A1 | Length | Inactive label |
| B1 | 15 | Numeric input |
| A2 | Width | Inactive label |
| B2 | 12 | Numeric input |
| A3 | Area | Inactive label |
| B3 | =B1 * B2 | Calculated output |

Use **Active cell** for an empty input or a text value. Give B3 the name SqrFt. Drag across a range to style or merge it. Drag the bottom or right edge of row and column headers to resize them. F2 edits a cell. Delete removes cells and their links. Undo restores them. Paste tab-separated data from a spreadsheet into a focused grid.

Select **Pages**, add a page, then **Add slot**. Schema creates a fixed placement. Collection provides a runtime add dialog and optional initial entries. Chart groups entries and plots one result per group. Text and Image are static content. Slots render in order and can be moved. Preview and publish require a page with content.

For repeating forms, create a category with typed shared fields, then use the pencil beside a schema name to assign it. Existing schemas must have matching active fields. New schemas created in a category start with those fields. A collection can use any schema in its category. Use Variables to create named lists, strings and numeric constants. List cells select a list variable in the inspector.

### Dynamic dropdowns

Set the cell type to **List**. Choose a list variable or a table column under **Options**, or click **ƒx** beside Options to enter a formula. Leave **Value** free of formulas so the customer can select a choice. Clear the Options formula to return to the source picker.

| Goal | Options formula |
| --- | --- |
| Switch between two list variables | `=IF(A1="x",ListA,ListB)` |
| Switch between two named ranges | `=IF(A1="x",Global.RangeA,Global.RangeB)` |
| Show materials for the current room | `=FILTER(Rates.Material,Rates.Group=A1)` |
| Offer the names people have entered in Rooms | `=UNIQUE(Rooms.RoomName)` |
| Offer only kitchens | `=ALL(Rooms.Kitchen.RoomName)` |

For the materials example, make a table named Rates with columns Group and Material. Enter Wood and Oak in one row, Wood and Ash in another, and Tile and Slate in a third. Set A1 to a List using Rates.Group. Put the FILTER formula in B1’s **Options**. Picking Wood offers Oak and Ash in that room. Another room can use Tile independently.

Options must return a collection. Blank items and duplicate labels are skipped in source order. An empty result is valid. Category references include all matching entries across pages. Choices are stored as text. Renaming or removing a source entry can make an earlier choice unavailable.

**If a choice disappears** defaults to **Keep and flag**. The old answer remains visible as unavailable and fails validation until fixed. **Clear selection** removes a previously valid choice when an edit invalidates it. **Select first available** chooses the first remaining option or clears the answer if none remain. Opening a saved document preserves its answers. If cascading automatic changes fail to settle, the app keeps the manual edit and flags unavailable choices.

### Collection cards

Under **Pages**, edit a Collection slot. Enable **Allow collapsing** and choose whether to start collapsed, expand new entries or keep only one open. The **Card title** and **Card summary** formulas use the category’s shared fields by name. Try `=RoomName` and `=SqrFt&" sq ft"`. Leaving the title blank shows the schema name. Folded entries still count in totals and show a warning when a field is invalid. Folding is local to the viewing session. Printing expands the cards.

### Chart your data

In **House Estimator**, go to **Pages → Estimate** and edit the **Area by flooring** slot. Select **Donut**. The starting kitchen and bathroom give you 180 square feet of hardwood and 80 of tile. Save the slot and select **Preview**. Change the room dimensions, then open **Estimate** to see the updated proportions.

![Chart slot editor with a donut preview of hardwood and tile](images/chart-editor.png)

To build your own, select **Pages → Add slot → Chart**.

1. Choose a data source. A **category** includes matching entries across all pages. A **collection** uses just one slot. Both expose shared fields. A **schema** includes every instance of that schema and exposes its active cells, including calculated cells.
2. Choose **Group by**. Use **Count entries** to count answers to a survey question, or choose a Number or Currency field for **Sum**, **Average**, **Minimum** or **Maximum**. Blank numeric values and calculation errors are skipped. Blank group labels appear as Other.
3. Pick a chart and sort order. Horizontal bars work well for long names. Vertical bars compare amounts. Line charts connect equally spaced groups, so sort a Date field by label for oldest first. Pie and donut charts show shares of the sum of the plotted groups. They need nonnegative results and a positive total.
4. Choose a palette or edit individual colors. Colors follow the displayed order and repeat after six groups. A line uses the first color. Expand **Titles, size and background** to set a maximum width, choose a background or adjust the axes and plot height where applicable. Horizontal bars grow with the number of groups.

The editor uses starting entries when available. Values marked **Sample data** only appear in the editor. **View data** opens a table in the published app, even if you hide the legend or value labels. Older charts open as horizontal bars with sums. Republish the project to include changes in a standalone HTML file.

### Enter formulas and copy cells

Select a cell and type `=`. Click a cell or use the arrow keys. The dashed amber outline tracks the reference while the solid blue outline stays on the destination. Moving again replaces the current reference. Type an operator such as `+` and pick a second operand. Press **Enter** to apply, **Tab** to apply and move across, or **Escape** to cancel. This works in the formula bar and the inspector's single-line equation field.

Press **F4** to cycle the current address through the four lock combinations. Dollar signs can also be typed directly.

| Reference | After pasting one column right and one row down |
| --- | --- |
| `A1` | `B2` |
| `$A$1` | `$A$1` |
| `A$1` | `B$1` |
| `$A1` | `$A2` |

Select a cell, drag across a rectangle, or extend the selection with **Shift + arrows**. Use **Ctrl+C** and **Ctrl+V** (Command on Mac), or the Copy and Paste icons beside Undo. Click the top-left destination before pasting. A larger selection that fits a whole number of copies repeats the block. Copy entire merged cells. Paste is one undo step.

Within a Studio project, copies carry formulas, input settings, labels, styles, validation, and merges. New active cells receive fresh IDs. Replacing an active field with another active field preserves its destination ID and name. Duplicate source names are omitted. Local named references stay bound to their named fields, while address-based references shift according to the locks. The toolbar uses a project-local clipboard. Other applications receive plain tab-separated text through system copy.

An address pointing to a label or blank cell remains a draft. The target keeps its inactive state. Activate the target to bind its UUID before publishing. Deleting an already linked cell breaks the reference, even if another cell later occupies its position.

### Edit rows and columns

Click a header to select a row or column. Shift-click another header to extend the selection. Use the side panel or right-click for insert, delete, resize, clear contents and clear formatting. The toolbar can style the selection. Clear contents keeps field IDs. Delete removes the selected rows or columns. Undo restores the previous grid and links.

When you insert a row above B5, references to that cell follow it to B6, even `$B$5`. Locks only control copying. Inserting inside a range or merge expands it. Deleting part shrinks it. Deleting a referenced field produces `#REF!`.

### Paste from a spreadsheet

Select a destination cell and press **Ctrl+V** or **Command+V**. When the browser supplies a Google Sheets compact table, Studio checks the original rectangle, formula positions and value counts. It uses the source addresses to move references with the selection and keeps the row and column locks. For example, `C$3` from B2:D23 becomes `B$2` when pasted at A1. If the map cannot be verified, Studio asks before falling back to HTML or text.

**Outside references require a deliberate repair.** When you paste B2:D23 back at B2, `=C26/C12` becomes `=#REF!(C26)/C12`. C12 stays linked. Replace the entire `#REF!(C26)` marker with the correct cell or value. Entering something at C26 alone cannot clear it. A partly copied range gets one marker for the full original range. Studio blocks publishing until you resolve the markers, even in an unused IF branch or inside IFERROR. Unknown names keep their spelling and show `#NAME?` until defined. Unsupported functions show `#UNSUPPORTED!`. Save JSON keeps the draft.

HTML can provide formulas, fills, text colors, bold, italic, alignment, size, simple borders and merges. Plain text can provide tab-separated data and formulas beginning with `=`. When the source location is unavailable, Studio uses the destination rectangle for A1 and absolute references. Paste at the original coordinates for the most reliable results. Clipboard data containing only answers cannot restore formulas. Conditional formatting rules, charts and macros are skipped.

### Tables and lookups

Open the [House Estimator](https://formspud.com/#try/house-estimator), choose **Use template** and select **Tables**. Change the labor cost for Carpet. Its **Price** recalculates from `=This.MaterialsCost+This.LaborCost`. In Preview, choose Carpet in a room to see the updated price.

Use **New table** to paste a tab-separated block with column headings. The table editor imports data values. Click a heading to change its type, set an optional unique key, move the column, or write a formula for every row. Column names and optional row names share one namespace per table. References follow their IDs when renamed or moved. A List cell can use a table column as its options.

| Goal | Formula |
| --- | --- |
| Find a price | `=LOOKUP(FlooringCosts.Price,FlooringCosts.Material,"Tile")` |
| Search to the left by price | `=XLOOKUP(4.5,FlooringCosts.Price,FlooringCosts.Material)` |
| Read one named intersection | `=FlooringCosts.Carpet.Price` |
| Choose row and column by text | `=INTERSECT(FlooringCosts,"Tile","LaborCost")` |
| Match two criteria in a table called Rates | `=LOOKUP(Rates.Price,Rates.Material,"Oak",Rates.Grade,"Premium")` |
| Search across a row named Codes and return the corresponding entry from Prices | `=LOOKUP(Rates.Prices,Rates.Codes,"A17")` |

FormSpud's `LOOKUP` takes the result first, then pairs of search fields and criteria. Use either rows or columns from one table. `XLOOKUP` takes the search value, search field and result field. Exact matches ignore case. Zero matches return `#N/A` and ambiguous matches return `#MULTIPLE!`. Use `IFERROR` to supply a fallback when appropriate. Text arguments to `INTERSECT` need updating if you rename the matching row or column.

### Global Workspace

This grid exists once per document. Give an active cell a name such as `TotalSqrFt` and enter `=SUM(Rooms.SqrFt)`. Any schema can read `=Global.TotalSqrFt`. You can also use the short name if a local field does not have that name. Select a rectangle and choose **Name range** to use it elsewhere, for example `=SUM(Global.Fees)`. Ranges keep their rectangular positions. Empty and inactive cells count as blanks.

Studio reports circular calculations as `#CYCLE!` with the chain of fields. This includes loops through a table or the workspace. `IFERROR` cannot hide a cycle. Preview with real inputs to exercise conditional branches. The workspace and tables are embedded in the app and stay off customer pages and out of saved input records. Anyone with the HTML can inspect the embedded data. Keep secrets elsewhere.

For a separate helper in every room, activate a schema cell, enter its formula and enable **Calculation only** under Behavior. The striped cell stays in Studio. It contributes no size or formatting to the published grid. Visible cells retain their grid coordinates, so put helpers beyond the edges to avoid gaps between visible cells. **Visible = false** keeps a cell’s layout space. Use **Global Workspace** for a single shared calculation.

### Position a slot

Under **Pages**, click the pencil on a slot and choose **Slot alignment**. **Full width** follows the browser width with a small margin on each side. **Left**, **Center**, and **Right** position the entire block within that space. Cell text keeps its own alignment. Large tables can scroll inside their slot on narrow screens.

Republish a project to put layout changes into a downloaded app.

### Brand the application

Open **Branding** in the sidebar. Set the app name, publisher, logo, about and contact text, license, and default colors. Check the live preview and choose **Save branding**. The published About dialog shows the application license and keeps the FormSpud notices separate. Logos must be PNG, JPEG, WebP or GIF files up to 2 MiB.

Under **Branding → Background picture**, upload a PNG, JPEG, WebP or GIF up to 2 MiB. Cover fills the background and may crop. Contain keeps the entire image in view. Stretch fills both dimensions. Tile repeats the original image. Original displays it once at native size. Adjust position and opacity, and choose whether the picture stays fixed when scrolling. Check placement in Preview at your target screen size. Images are embedded in the project and published HTML and omitted when printing. Large pictures count towards the project size limit.

In **Pages**, select the paint bucket beside a page to override its background. Choose **Use app setting**, **No picture** or **Custom picture**. The color override works independently. Edit a **Collection** slot to customize the Add button label and color. Uncheck the custom color option to follow the project default again. In House Estimator the Rooms page has a Collection, so it includes **Add Room**. House info uses a fixed Schema slot, so it has no Add button.

### Formula rules

- Use identifiers such as SqrFt or HouseData. Names are unique ignoring case. The grid binds addresses and field names to UUIDs. A category field has its own ID. A saved instance carries a fresh UUID, the parent schema UUID and the placement UUID.
- Use `=IF(B7="yes",B6,0)`, `=SUM(Rooms.SqrFt)` or `=SUM(ALL(Rooms.Kitchen.SqrFt))`. The first aggregate includes every matching instance in the document, across pages and placements. A direct reference like `HouseData.Type` needs one instance. Category membership is flat in this release.
- Use the **ƒx** buttons for boolean behavior, validation and fill. For example, enter `=Value > 0` under Data validation or `=IF(Value > 100,"#e1f3e9","#ffffff")` under Fill color. A validation failure shows a message but allows saving a draft. Hidden and disabled fields still participate in calculations.
- Join text with `=OwnerFirstName&" "&OwnerLastName` or `TEXTJOIN`. Other text functions include CONCAT, LEN, LEFT, RIGHT, TRIM, UPPER, LOWER and SUBSTITUTE.
- Use SUM, ALL, COUNT, AVERAGE, MIN, MAX, ABS, ROUND, IF, IFERROR, AND, OR and NOT. Ranges such as `=SUM(A1:A10)` are supported. Conditional functions include SUMIF, SUMIFS, COUNTIF, COUNTIFS, AVERAGEIF and AVERAGEIFS. Pass FILTER or UNIQUE to another function, for example `=SUM(FILTER(FlooringCosts.Price,FlooringCosts.Price>5))`. See [Tables and lookups](#tables-and-lookups) for LOOKUP, XLOOKUP and INTERSECT.
- Comparisons support =, <>, <, >, <= and >=. Indirect addressing, scripts and arbitrary JS are unsupported. Empty numeric inputs contribute zero. Empty numeric aggregates return zero. Numbers use floating point. Currency display uses USD and does not implement accounting-grade decimal arithmetic.
- Cell properties in Studio use one sample of each schema. Preview uses the actual page placements and starting collection entries. The status bar opens project checks. Runtime-only reference or arithmetic errors can still occur as data changes.

### Additional numeric functions

| Formula | Result |
| --- | --- |
| `=MEDIAN(Rooms.SqrFt)` | Middle number, or the mean of the middle pair |
| `=MINIFS(Rates.Price,Rates.Group,"Wood")` or `=MAXIFS(Rates.Price,Rates.Group,"Wood")` | Lowest or highest matching numeric value. Add more column and criterion pairs to narrow the search. |
| `=CEILING(13,5)`, `=FLOOR(13,5)` | 15 and 10. Positive multiple required, default 1. Round toward positive or negative infinity respectively. |
| `=ROUNDUP(-1.21,1)`, `=ROUNDDOWN(-1.21,1)` | −1.3 and −1.2. Round away from or toward zero. Digits default to 0. |
| `=INT(-1.2)`, `=MOD(-7,3)` | −2 and 2. MOD uses the divisor’s sign. |
| `=SQRT(25)`, `=POWER(2,3)` | 5 and 8 |
| `=COUNTA(A1:A10)`, `=COUNTBLANK(A1:A10)` | Number of populated or empty positions. Empty text counts as blank. COUNTA matches FormSpud’s existing COUNT. |

MEDIAN, MINIFS and MAXIFS skip blanks and return zero for no numeric entries. Click **Formula guide** for the complete list supported by the embedded engine.

### Limits and compatibility

The grid expands on scroll up to 256 columns and 5,000 rows. Keep a sheetlet within 25,000 bounding grid positions and 8,000 stored cells. Only styled or populated cells persist. The player crops the empty perimeter and preserves gaps. Merges are limited to 32 columns and 50 rows. A document can hold 500 instances. Stay below 16 MiB per JSON file and 2 MiB per image.

Tables support up to 128 columns and 5,000 rows each, with 50,000 table cells across the project. A range can include up to 8,000 positions.

**FormSpud 1.0.0** starts the versioned file format. Unversioned development files cannot be imported. The `formspudVersion` field records the software release. Major versions indicate breaking changes, minor versions add compatible features such as new functions, and patches fix bugs. A reader accepts earlier minor versions within its major and any patch of a supported minor. Use a newer Studio for projects saved with a newer minor release.

**Your app’s data version** is independent. The project ID and data version identify compatible customer files. Keep the editable project for each release. Increase the data version in Project settings for breaking changes. There is no migration wizard or historical version store. Older versions are rejected when incompatible. Keep an original copy before applying a new release. Loaded data can recalculate with newer rules.
