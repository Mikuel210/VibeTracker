const vscode = require('vscode');

let rangeDictionary = {} // filename: range array

/**
 * @param {vscode.ExtensionContext} context
 */
function activate(context) {
	const disposable = vscode.commands.registerTextEditorCommand("vibetracker.toggle-ai-written", (editor, edit) => {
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
			updateDecorations(editor)

			enable = false;
		});
	
		// Else, create new range
		if (enable)
			addRange(key, range);
			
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
			if (!activeEditor || event.document != activeEditor.document) return;

			let key = getKey();
			let ranges = event.contentChanges;

			rangeDictionary[key].forEach(range => {
				let rangeIndex = rangeDictionary[key].indexOf(range);
				let newRange = new vscode.Range(range.start, range.end);
				let contained = false;

				ranges.forEach(e => {
					if (e.range.contains(range))
						contained = true;

					if (contained) return

					let previousText = vscode.window.activeTextEditor.document.getText(e.range);
					let previousLength = previousText.length;
					let previousLines = (previousText.match(/\n/g) || []).length;
					let previousCharacters = previousLength - previousLines - (previousText.match(/\r/g) || []).length;

					let newText = e.text;
					let newLength = newText.length;
					let newLines = (newText.match(/\n/g) || []).length;
					let newCharacters = newLength - newLines - (newText.match(/\r\n/g) || []).length;

					let length = newLength - previousLength;
					let lines = newLines - previousLines;
					let characters = newCharacters - previousCharacters;

					if (e.range.start.line != range.start.line && e.range.start.line != range.end.line) 
						characters = 0;

					if (range.start.isAfterOrEqual(e.range.end))
						newRange = new vscode.Range(newRange.start.translate(lines, characters), newRange.end);
					
					if (range.end.isAfterOrEqual(e.range.end))
						newRange = new vscode.Range(newRange.start, newRange.end.translate(lines, characters));
				})

				rangeDictionary[key].splice(rangeIndex, 1);
				if (!contained) addRange(key, newRange)
			});
			
			updateDecorations(activeEditor)
		})
	);

	if (vscode.window.activeTextEditor) {
		updateDecorations(vscode.window.activeTextEditor);
	}
}

function getKey() {
	let key = vscode.window.activeTextEditor.document.fileName;
	if (!(key in rangeDictionary)) rangeDictionary[key] = [];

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

	rangeDictionary[key].push(finalRange);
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
	let key = getKey();
	editor.setDecorations(decorationType, rangeDictionary[key]);
}



function deactivate() {}

module.exports = {
	activate,
	deactivate
}
