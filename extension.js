const vscode = require('vscode');

let rangeDictionary // dict: (filename: range array)
let textDictionary = {} // dict: (filename: contents)
let documentItem
let workspaceItem

/**
 * @param {vscode.TextDocument} document
 * @param {vscode.Range} range
 */
function rangeToOffsets(document, range) {
  return { start: document.offsetAt(range.start), end: document.offsetAt(range.end) };
}

/**
 * @param {vscode.TextDocument} document
 * @param { start: number; end: number } off
 */
function offsetsToRange(document, offset) {
  return new vscode.Range(document.positionAt(offset.start), document.positionAt(offset.end));
}

/**
 * @param {vscode.ExtensionContext} context
 */
function activate(context) {
	// Get storage
	loadRanges(context);

	let disposable = vscode.commands.registerTextEditorCommand("vibetracker.toggle-ai-written", (editor, edit) => {
		let enable = true;
		let range = new vscode.Range(editor.selection.start, editor.selection.end);
		let key = getKey();

		// Check if ranges are intersecting
		let range1;
		let range2;

		rangeDictionary[key].forEach(element => {
			if (!element.contains(range)) return;

			// Delete if equal
			if (element.isEqual(range)) {
				let index = rangeDictionary[key].indexOf(element);
				rangeDictionary[key].splice(index, 1);

				enable = false;
				return;
			}
			
			// Intersect ranges
			let index = rangeDictionary[key].indexOf(element);
			rangeDictionary[key].splice(index, 1);

			let intersection = element.intersection(range);
			range1 = new vscode.Range(element.start, intersection.start);
			range2 = new vscode.Range(intersection.end, element.end);

			addRange(key, range1);
			addRange(key, range2);
			updateDecorations(editor);

			enable = false;
		});
	
		// Else, create new range
		if (enable)
			addRange(key, range);
			
		updateDecorations(editor);
		updateStorage(context);
	});

	context.subscriptions.push(disposable);

	// Status bar item
	documentItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right);
	documentItem.show()
	context.subscriptions.push(documentItem)

	workspaceItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right);
	workspaceItem.show()
	context.subscriptions.push(workspaceItem)

	// Reload decorations automatically
	context.subscriptions.push(
		vscode.window.onDidChangeActiveTextEditor(editor => {
			if (!editor) return;

			updateDecorations(editor);

			let key = getKey(editor);
			textDictionary[key] = editor.document.getText();
		})
	);

	context.subscriptions.push(
		vscode.workspace.onDidChangeTextDocument(event => {
			let activeEditor = vscode.window.activeTextEditor;
			if (!activeEditor || event.document != activeEditor.document) return;

			let key = getKey();
			
			event.contentChanges.forEach(changes => {
				const editStart = changes.rangeOffset;         // offset in old document
				const removedLength = changes.rangeLength;

				if (removedLength > 0) removedLength += 1

				const editEnd = editStart + removedLength;      // end offset in old doc
				
				let insertedLength = 0;
				try { insertedLength = changes.text.length; } catch {}
				
				const insertedLines = (changes.text.match(/\n/g) || []).length;
				const insertedCharacters = insertedLength - insertedLines;

				const removedText = textDictionary[key].substring(editStart, editEnd);
				const removedLines = (removedText.match(/\n/g) || []).length;
				const removedCharacters = removedLength - removedLines;

				const delta = insertedLength - removedLength;      // shift to apply for ranges after edit
				const deltaLines = insertedLines - removedLines;
				const deltaCharacters = insertedCharacters - removedCharacters;

				console.log(insertedLines)
				console.log(removedLines)
				console.log(removedText)
				console.log(delta)
				console.log("-----")

				for (let i = rangeDictionary[key].length - 1; i >= 0; i--) {
					const range = rangeDictionary[key][i];
					let newRange = new vscode.Range(range.start, range.end);
					
					const startOffset = activeEditor.document.offsetAt(range.start);
					const endOffset = activeEditor.document.offsetAt(range.end);

					if (editStart <= startOffset && editEnd >= endOffset) {
						rangeDictionary[key].splice(i, 1);
						console.log("Removing range")
						continue;
					}

					if (startOffset >= editEnd) {
						let start = newRange.start.translate(deltaLines, deltaCharacters);
						newRange = new vscode.Range(start, newRange.end)
					}

					if (endOffset >= editEnd) {
						let end = newRange.end.translate(deltaLines, deltaCharacters);
						newRange = new vscode.Range(newRange.start, end)
					}

					console.log(range)
					console.log(newRange)
					console.log("------")

					rangeDictionary[key].splice(i, 1);
					rangeDictionary[key].push(newRange);
				}
			})

			updateDecorations(activeEditor);
			updateStorage(context);5
			textDictionary[key] = event.document.getText();
		})
	);

	if (vscode.window.activeTextEditor) {
		let editor = vscode.window.activeTextEditor;
		updateDecorations(editor, context);

		let key = getKey(editor);
		textDictionary[key] = editor.document.getText();
	}
}

function getKey(editor = undefined) {
	let key

	if (editor === undefined) key = vscode.window.activeTextEditor.document.fileName;
	else key = editor.document.fileName

	if (!(key in rangeDictionary)) rangeDictionary[key] = [];
	else if (rangeDictionary[key] === undefined) rangeDictionary[key] = [];

	return key;
}

function addRange(key, range) {
	let unionArray = []

	rangeDictionary[key].forEach(element => {
		if (element.intersection(range) === undefined) return;
		unionArray.push(element);
	});

	let finalRange = range;

	unionArray.forEach(e => {
		finalRange = finalRange.union(e);
		let index = rangeDictionary[key].indexOf(e);
		rangeDictionary[key].splice(index, 1);
	});

	if (finalRange === undefined) return;
	rangeDictionary[key].push(finalRange);
}

function loadRanges(context) {
	let object = context.workspaceState.get("rangeDictionary")
	if (object === undefined) object = {}

	Object.keys(object).forEach((key, index) => {
		object[key] = object[key].map(e => {
			return new vscode.Range(
				new vscode.Position(e[0].line, e[0].character),
				new vscode.Position(e[1].line, e[1].character)
			)
		})
	});

	rangeDictionary = object
}


function getDocumentAIPercentage(keyIn = "") {
	let key

	if (keyIn == "") key = getKey();
	else key = keyIn;

	let document = vscode.window.activeTextEditor.document;
	let ranges = rangeDictionary[key];

	let aiLength = 0;
	ranges.forEach(e => aiLength += document.getText(e).length);
	
	let percentage = aiLength / document.getText().length;

	return percentage
}

function getWorkspaceAIPercentage() {
	let percentages = []
	Object.keys(rangeDictionary).forEach(e => percentages.push(getDocumentAIPercentage(e)))
/*
	Object.keys(rangeDictionary).forEach(e => console.log(e))
	console.log(percentages)
*/
	let percentage = 0;
	percentages.forEach(e => percentage += e);
	percentage /= Math.max(1, percentages.length);

	return percentage;
}

const decorationType = vscode.window.createTextEditorDecorationType({
	dark: {
		backgroundColor: "#ffffff60"
	},
	light: {
		backgroundColor: "#00000060"
	}
});

function updateDecorations(editor) {
	let key = getKey(editor);
	editor.setDecorations(decorationType, rangeDictionary[key]);

	// Update status bar items
	let documentPercentage = getDocumentAIPercentage();
	let workspacePercentage = getWorkspaceAIPercentage();
	let documentPercentageText = Math.floor(documentPercentage * 100) + "%";
	let workspacePercentageText = Math.floor(workspacePercentage * 100) + "%";

	documentItem.text = "$(notebook-edit) Document: " + documentPercentageText + " AI";
	workspaceItem.text = "$(symbol-folder) Workspace: " + workspacePercentageText + " AI";

	documentItem.backgroundColor = documentPercentage > 0.3 ? 
		new vscode.ThemeColor('statusBarItem.warningBackground') : ""

	workspaceItem.backgroundColor = workspacePercentage > 0.3 ? 
		new vscode.ThemeColor('statusBarItem.warningBackground') : ""
}

function updateStorage(context) {
	context.workspaceState.update("rangeDictionary", rangeDictionary)
}



function deactivate() {}

module.exports = {
	activate,
	deactivate
}
