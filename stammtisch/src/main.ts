import { mount } from 'svelte';
import App from './App.svelte';
import './app.css';
import { installation } from './lib/installation.svelte';

installation.lauschen();

const target = document.getElementById('app');
if (!target) throw new Error('Element #app fehlt in index.html');

export default mount(App, { target });
