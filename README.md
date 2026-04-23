
Scratch Paper - Chrome Extension

Scratch Paper is a simple, lightweight Chrome extension that acts as a barebones notepad for quick note-taking. It provides users with an easy-to-access popup to write, organize, and save notes directly from the browser. With support for multiple notes and user-customizable settings, Scratch Paper makes jotting down quick thoughts and ideas seamless.

Features
Quick Notes: Open a popup window to quickly write notes and organize them.
Multiple Pages: Easily create and switch between up to 6 different notes.
Automatic Saving: Notes are automatically saved between sessions. Edits are instantly preserved, so no content is lost.
Customizable Settings: Users can set the default note title, adjust the font, and choose the background color of the text area.
Intuitive Design: Navigate between pages easily, add new notes, or delete old ones, all through a simple interface.
Persistent Notes: All notes remain available even after closing the popup or Chrome itself.



Usage
Click the "Scratch Paper" icon in your Chrome toolbar to open the note popup.
Use the text area to type your notes. Your content is automatically saved.
Add new notes by clicking the "+" icon in the top right corner. You can create up to 6 different notes.
Switch between notes by clicking on the saved notes (displayed in boxes with their titles) at the top.
Delete notes by clicking the "-" icon. Confirm your action to remove the selected note.
Access settings by clicking the gear icon in the top left corner. Customize the default title, font, and background color of your note area.


Development

File Structure
manifest.json: Configuration for the Chrome extension.
popup.html: The HTML file for the popup window interface.
popup.js: JavaScript file containing the core logic for note-taking, saving, and managing multiple pages.
options.html: The settings page where users can adjust their preferences.
options.js: JavaScript file for handling the settings options.
styles.css: CSS file to style the popup interface and settings page.
Adding Features
To add more features or modify the current functionality, edit the popup.js and options.js files. These control the note-saving logic and settings behavior.
Update the manifest.json if new permissions or background scripts are added.