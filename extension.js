const vscode = require('vscode');

let selectionDictionary = {} // filename: selection array

/**
 * @param {vscode.ExtensionContext} context
 */
function activate(context) {
	const disposable = vscode.commands.registerTextEditorCommand("vibetracker.toggle-ai-written", (editor, edit) => {
		let enable = true;
		let selection = editor.selection;

		// Create range array if not present
		let key = editor.document.fileName
		if (!(key in selectionDictionary)) selectionDictionary[key] = []

		// Check if ranges are intersecting
		let selection1;
		let selection2;

		selectionDictionary[key].forEach(element => {
			if (!element.contains(selection)) return;

			// Delete if equal
			if (element.isEqual(selection)) {
				let index = selectionDictionary[key].indexOf(element);
				selectionDictionary[key].splice(index, 1);

				enable = false;
				return;
			}
			
			// Intersect ranges
			let index = selectionDictionary[key].indexOf(element);
			selectionDictionary[key].splice(index, 1);

			let intersection = element.intersection(selection);
			selection1 = new vscode.Range(element.anchor, intersection.anchor);
			selection2 = new vscode.Range(intersection.active, element.active);

			addSelection(key, selection1);
			addSelection(key, selection2);
			updateDecorations(editor)

			enable = false;
		});
	
		// Else, create new range
		if (enable)
			addSelection(key, selection);
			
		updateDecorations(editor);
	});

	context.subscriptions.push(disposable);

	// Reload decorations automatically
	context.subscriptions.push(
		vscode.window.onDidChangeActiveTextEditor(editor => {
			if (!editor) return;
			updateDecorations(editor);
		})
	);

	context.subscriptions.push(
		vscode.workspace.onDidChangeTextDocument(event => {
			let activeEditor = vscode.window.activeTextEditor;

			if (activeEditor && event.document === activeEditor.document)
				updateDecorations(activeEditor)
		})
	);

	if (vscode.window.activeTextEditor)
		updateDecorations(vscode.window.activeTextEditor);
}

function addSelection(key, selection) {
	let unionArray = []
	let rangeArray = []
	let range1 = new vscode.Range(selection.anchor, selection.active);
	
	selectionDictionary[key].forEach(element => {
		let range2 = new vscode.Range(element.anchor, element.active);
		rangeArray.push(range2);

		if (range2.intersection(range1) === undefined) return;
		unionArray.push(range2);
	});

	let finalRange = range1;

	unionArray.forEach(e => {
		finalRange = finalRange.union(e);
		let index = rangeArray.indexOf(e);

		selectionDictionary[key].splice(index, 1);
	});

	let finalSelection = new vscode.Selection(finalRange.start, finalRange.end);
	selectionDictionary[key].push(finalSelection);
}

const decorationType = vscode.window.createTextEditorDecorationType({
	dark: {
		backgroundColor: "#ffffff20"
	},
	light: {
		backgroundColor: "#00000020"
	}
});

function updateDecorations(editor) {
	let key = editor.document.fileName
	if (!(key in selectionDictionary)) selectionDictionary[key] = [];

	let rangeArray = selectionDictionary[key].map(e => new vscode.Range(e.anchor, e.active));
	editor.setDecorations(decorationType, rangeArray);
}



function deactivate() {}

module.exports = {
	activate,
	deactivate
}
